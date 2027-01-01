import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const manifestPath = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');
const buildGradlePath = path.join(appDir, 'build.gradle');
const resDir = path.join(appDir, 'src', 'main', 'res');
const nativeDir = path.join(path.dirname(new URL(import.meta.url).pathname), 'native');

// Build for Google Play, without the features listed at IS_PLAY_BUILD in src/lib/appVersion.ts
const isPlay = process.env.KAUCJUSZ_PLAY === 'true';

if (!fs.existsSync(appDir)) {
  console.error('Brak katalogu android/app. Najpierw uruchom: npx cap add android');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml — camera for the barcode scanner, installing updates
function patchManifest() {
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const additions = [
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
  ]
    .filter((line) => !isPlay || !/INSTALL_PACKAGES|LOCATION|location/.test(line))
    .filter((line) => !xml.includes(line));
  if (isPlay && !xml.includes('SCHEDULE_EXACT_ALARM')) {
    // Added by the notifications plugin; the reminders do not use exact alarms
    xml = xml.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
    additions.push('<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" tools:node="remove" />');
  }

  if (additions.length > 0) {
    xml = xml.replace(
      '</manifest>',
      `    ${additions.join('\n    ')}\n</manifest>`
    );
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log('Zaktualizowano uprawnienia w AndroidManifest.xml.');
  }

  // Vouchers shared from other apps and opened from links
  if (!xml.includes('android.intent.action.SEND')) {
    const launcher = /(<category android:name="android\.intent\.category\.LAUNCHER" \/>\s*<\/intent-filter>)/;
    if (!launcher.test(xml)) throw new Error('Nie znaleziono głównego intent-filter w AndroidManifest.xml.');
    const filter = (body) => `\n\n            <intent-filter>\n${body.map((l) => `                ${l}`).join('\n')}\n            </intent-filter>`;
    const view = [
      '<action android:name="android.intent.action.VIEW" />',
      '<category android:name="android.intent.category.DEFAULT" />',
      '<category android:name="android.intent.category.BROWSABLE" />',
    ];
    const filters = [
      filter([
        '<action android:name="android.intent.action.SEND" />',
        '<category android:name="android.intent.category.DEFAULT" />',
        '<data android:mimeType="image/*" />',
        '<data android:mimeType="text/plain" />',
      ]),
      filter([...view, '<data android:scheme="kaucjusz" android:host="kupon" />']),
      filter([
        ...view,
        '<data android:scheme="https" android:host="nikarmo.github.io" android:pathPrefix="/Kaucjusz" />',
      ]),
    ];
    xml = xml.replace(launcher, (match) => match + filters.join(''));
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log('Dodano odbieranie udostępnionych kuponów i linków.');
  }

  // Reminder shown when a shop's loyalty app is opened
  if (!isPlay && !xml.includes('.TillReminderService')) {
    const service = `
        <service
            android:name=".TillReminderService"
            android:exported="true"
            android:label="@string/till_reminder_label"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/till_reminder_service" />
        </service>
`;
    const serviceXml = fs.readFileSync(path.join(nativeDir, 'res', 'xml', 'till_reminder_service.xml'), 'utf8');
    const apps = /packageNames="([^"]+)"/.exec(serviceXml)[1].split(',');
    const queries = `
    <queries>
${apps.map((app) => `        <package android:name="${app}" />`).join('\n')}
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.HOME" />
        </intent>
    </queries>
`;
    if (!xml.includes('</application>')) throw new Error('Nie znaleziono </application> w AndroidManifest.xml.');
    xml = xml
      .replace('</application>', `${service}    </application>`)
      .replace('</manifest>', `${queries}</manifest>`);
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log('Dodano przypomnienie przy kasie.');
  }
}

// 1b. Native code and its resources
function copyNativeSources() {
  const target = path.join(appDir, 'src', 'main', 'java', 'pl', 'kaucjusz', 'app');
  if (!fs.existsSync(path.join(target, 'MainActivity.java'))) {
    throw new Error(`Nie znaleziono MainActivity.java w ${target}.`);
  }
  const isLeftOut = (name) => isPlay && /^(Till|AppUpdate)/.test(name);
  for (const file of fs.readdirSync(nativeDir).filter((name) => name.endsWith('.java') && !isLeftOut(name))) {
    fs.copyFileSync(path.join(nativeDir, file), path.join(target, file));
  }
  if (isPlay) {
    const activity = path.join(target, 'MainActivity.java');
    const java = fs.readFileSync(activity, 'utf8');
    fs.writeFileSync(activity, java.replace(/^\s*registerPlugin\((Till|AppUpdate)\w*\.class\);\n/gm, ''), 'utf8');
  } else {
    // All of these belong to the reminder at the till
    fs.cpSync(path.join(nativeDir, 'res'), resDir, { recursive: true });
  }
  console.log(`Skopiowano natywny kod (${isPlay ? 'wersja dla Google Play' : 'pełna wersja'}).`);
}

// 2. Copy persistent debug keystore (Base64) so CI debug builds keep a constant signature
function copyPersistentDebugKeystore() {
  const scriptDir = path.dirname(new URL(import.meta.url).pathname);
  const srcB64 = path.join(scriptDir, 'debug-keystore.b64');
  const dstB64 = path.join(appDir, 'debug-keystore.b64');
  if (fs.existsSync(srcB64)) {
    fs.copyFileSync(srcB64, dstB64);
    console.log('Skopiowano stały debug-keystore.b64 do android/app/debug-keystore.b64.');
  }
}

// 3. Patch android/app/build.gradle — stable debug signing + release signing from environment
function patchBuildGradle() {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');

  if (!gradle.includes('signingConfigs')) {
    const replacement = `signingConfigs {
        debug {
            def persistentB64 = file("debug-keystore.b64")
            if (persistentB64.exists()) {
                def decodedKeystore = new File(
                    System.getProperty("java.io.tmpdir"),
                    "kaucjusz-persistent-debug.keystore"
                )
                def expectedBytes = java.util.Base64.getMimeDecoder().decode(persistentB64.text)
                if (!decodedKeystore.exists() || !java.util.Arrays.equals(decodedKeystore.bytes, expectedBytes)) {
                    decodedKeystore.parentFile?.mkdirs()
                    decodedKeystore.bytes = expectedBytes
                }
                storeFile decodedKeystore
                storePassword "android"
                keyAlias "androiddebugkey"
                keyPassword "android"
            }
        }
        release {
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                signingConfig signingConfigs.release
            }
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }`;

    const updated = gradle.replace(
      /buildTypes\s*\{\s*release\s*\{[\s\S]*?\}\s*\}/,
      replacement
    );

    if (updated === gradle) {
      console.error('Nie udało się dopasować bloku buildTypes w android/app/build.gradle.');
      process.exit(1);
    }
    gradle = updated;
    fs.writeFileSync(buildGradlePath, gradle, 'utf8');
    console.log('Zaktualizowano android/app/build.gradle (stałe podpisywanie debug i release).');
  }
}

// 3. Generate native Kaucjusz launcher icons (PNGs + adaptive background color)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

function renderIconPng(size, { transparentBg = false, paddingRatio = 0.16, roundMask = false } = {}) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const bg = transparentBg ? [0, 0, 0, 0] : [13, 110, 79, 255]; // #0D6E4F
  const card = [255, 255, 255, 255];
  const ink = [17, 24, 20, 255];
  const accent = [13, 110, 79, 255];
  const soft = [213, 229, 223, 255];

  const cx0 = size * paddingRatio;
  const cx1 = size * (1 - paddingRatio);
  const cy0 = size * (paddingRatio + 0.05);
  const cy1 = size * (1 - paddingRatio - 0.05);
  const cr = size * 0.06;
  const center = size / 2;
  const radiusSq = (size * 0.48) * (size * 0.48);

  const bars = [
    [0.10, 0.16, ink],
    [0.20, 0.235, ink],
    [0.275, 0.365, ink],
    [0.405, 0.445, ink],
    [0.485, 0.565, ink],
    [0.605, 0.64, ink],
    [0.68, 0.75, ink],
    [0.79, 0.88, accent],
  ];

  function inRoundedRect(x, y, x0, y0, x1, y1, r) {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
    const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
    return dx * dx + dy * dy <= r * r;
  }

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      let col = bg;
      if (roundMask) {
        const dx = x - center;
        const dy = y - center;
        if (dx * dx + dy * dy > radiusSq) {
          col = [0, 0, 0, 0];
        }
      }
      if (col[3] !== 0 || transparentBg) {
        if (inRoundedRect(x, y, cx0, cy0, cx1, cy1, cr)) {
          col = card;
          const nx = (x - cx0) / (cx1 - cx0);
          const ny = (y - cy0) / (cy1 - cy0);
          if (ny >= 0.16 && ny <= 0.72) {
            for (const [b0, b1, bc] of bars) {
              if (nx >= b0 && nx <= b1) {
                col = bc;
                break;
              }
            }
          }
          if (ny >= 0.42 && ny <= 0.465 && nx >= 0.06 && nx <= 0.94) {
            col = accent;
          }
          if (ny >= 0.80 && ny <= 0.865 && nx >= 0.18 && nx <= 0.82) {
            col = soft;
          }
        }
      }
      const idx = rowStart + 1 + x * 4;
      raw[idx] = col[0];
      raw[idx + 1] = col[1];
      raw[idx + 2] = col[2];
      raw[idx + 3] = col[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function patchIcons() {
  const densities = [
    { dir: 'mipmap-mdpi', legacy: 48, fg: 108 },
    { dir: 'mipmap-hdpi', legacy: 72, fg: 162 },
    { dir: 'mipmap-xhdpi', legacy: 96, fg: 216 },
    { dir: 'mipmap-xxhdpi', legacy: 144, fg: 324 },
    { dir: 'mipmap-xxxhdpi', legacy: 192, fg: 432 },
  ];

  for (const d of densities) {
    const targetDir = path.join(resDir, d.dir);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(
      path.join(targetDir, 'ic_launcher.png'),
      renderIconPng(d.legacy, { paddingRatio: 0.16 })
    );
    fs.writeFileSync(
      path.join(targetDir, 'ic_launcher_round.png'),
      renderIconPng(d.legacy, { paddingRatio: 0.20, roundMask: true })
    );
    fs.writeFileSync(
      path.join(targetDir, 'ic_launcher_foreground.png'),
      renderIconPng(d.fg, { transparentBg: true, paddingRatio: 0.26 })
    );
  }

  const bgColorXml = path.join(resDir, 'values', 'ic_launcher_background.xml');
  fs.mkdirSync(path.dirname(bgColorXml), { recursive: true });
  fs.writeFileSync(
    bgColorXml,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D6E4F</color>\n</resources>\n`,
    'utf8'
  );
  console.log('Wygenerowano natywne ikony Androida dla Kaucjusza.');
}

patchManifest();
copyNativeSources();
copyPersistentDebugKeystore();
patchBuildGradle();
patchIcons();
