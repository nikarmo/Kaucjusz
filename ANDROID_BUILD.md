# Budowanie i aktualizacja pliku APK (GitHub Actions)

Kaucjusz spełnia wszystkie 3 warunki aktualizacji **in-place** (instalacja nowej wersji na już zainstalowaną bez usuwania aplikacji i utraty kuponów):

1. **Stałe `applicationId`**: `pl.kaucjusz.app` (`capacitor.config.ts`).
2. **Stały klucz podpisu**:
   - **Bez sekretów (`-debug.apk`)**: stały klucz `scripts/debug-keystore.b64`. Jest publiczny, więc każdy może nim podpisać fałszywą wersję. Używaj takiego APK tylko sam i pobieraj go wyłącznie z tego repozytorium.
   - **Z sekretami (`-release.apk`)**: własny klucz z GitHub Secrets (konfiguracja niżej), wymagany przed udostępnieniem aplikacji innym. Build z tagu `v*` bez sekretów kończy się błędem.
3. **Automatycznie rosnący `versionCode`**: `100 + GITHUB_RUN_NUMBER` podmieniany przed `./gradlew assemble*`.

## Konfiguracja klucza release (GitHub Secrets)

### 1. Wygeneruj plik Keystore

```bash
keytool -genkeypair -v \
  -keystore kaucjusz-release.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias kaucjusz
```

### 2. Zakoduj plik Keystore do Base64

- **Linux**: `base64 -w 0 kaucjusz-release.jks`
- **macOS**: `base64 -i kaucjusz-release.jks | tr -d '\n'`
- **Windows (PowerShell)**: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("kaucjusz-release.jks")) | Set-Clipboard`

### 3. Dodaj 4 sekrety w GitHubie

Wejdź w **Settings → Secrets and variables → Actions → New repository secret** i dodaj:

| Nazwa sekretu | Wartość |
| :--- | :--- |
| `ANDROID_KEYSTORE_BASE64` | Ciąg Base64 pliku keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Hasło do keystore |
| `ANDROID_KEY_ALIAS` | `kaucjusz` |
| `ANDROID_KEY_PASSWORD` | Hasło do klucza |

Zachowaj plik `.jks` i hasła także poza GitHubem (np. w menedżerze haseł). Po ich utracie nie da się już aktualizować zainstalowanej aplikacji.

## Przejście z debug na release (jednorazowo)

Android nie pozwala zmienić klucza przy aktualizacji, dlatego:

1. Zaktualizuj aplikację do najnowszego `-debug.apk` (`b13` i starsze nie eksportują plików na Androidzie).
2. Zrób **Aplikacja → Kopia JSON** i sprawdź, czy plik da się otworzyć poza aplikacją.
3. Dopiero wtedy odinstaluj aplikację i zainstaluj `-release.apk`.
4. Wczytaj kopię przez **Aplikacja → Import JSON**.

Buildy do `b30` miały `applicationId` `pl.kauciabox.app`. Nowsze instalują się obok nich jako osobna aplikacja, a kupony przenosi się przez **Kopia JSON** i **Import JSON**.

Buildy `b15` i `b16` (`-test.apk`) miały jednorazowe klucze. Ich też nie da się zaktualizować bez odinstalowania.

## Schemat wersjonowania (SemVer + numer builda)

- **Push na `main` / `master`, PR lub `workflow_dispatch`**: wersja bazowa z `package.json`, `versionName = <MAJOR.MINOR.PATCH>+b<RUN_NUM>`, artefakt `Kaucjusz-android-v<wersja>-b<RUN_NUM>`, plik `Kaucjusz-v<wersja>-b<RUN_NUM>-release.apk` (bez sekretów: `-debug.apk`).
- **Tag `v*` (np. `v1.1.0`)**: `versionName = 1.1.0`, plik `Kaucjusz-v1.1.0-release.apk` automatycznie podpinany pod **GitHub Release**.

Wersję w `package.json` podnosimy przy każdym scaleniu z `main`: `npm version minor --no-git-tag-version` przy nowej funkcji (1.1.0 → 1.2.0), `npm version patch --no-git-tag-version` przy samych poprawkach (1.1.0 → 1.1.1). Numer builda rośnie sam i to on decyduje, czy aplikacja zaproponuje aktualizację.

## Stały link do APK

`https://nikarmo.github.io/Kaucjusz/Kaucjusz.apk` pobiera najnowszą wersję z `main` bez konta GitHub.

- Po zmianie na `main` najpierw buduje się APK, a potem `Deploy PWA` publikuje stronę razem z tym plikiem. Gdy APK się nie zbuduje, na stronie zostaje poprzednia wersja.
- Bez sekretów jest to wersja debug podpisana publicznym kluczem. Większej grupie udostępniaj dopiero wersję z własnym kluczem (przejście na niego wymaga odinstalowania wersji debug).

## Aktualizacje w aplikacji

Razem ze stroną publikują się `version.json` i `Kaucjusz-<versionCode>.apk`. Aplikacja na Androidzie sprawdza ten plik przy każdym otwarciu, także po powrocie z tła (najwyżej raz na minutę), pokazuje pasek o nowszej wersji i po dotknięciu „Aktualizuj” pobiera APK i otwiera instalator Androida. Instalację zawsze potwierdza użytkownik, a Android odrzuci plik podpisany innym kluczem.

## Przypomnienie przy kasie

`TillReminderService` to usługa ułatwień dostępu ograniczona w `scripts/native/res/xml/till_reminder_service.xml` do aplikacji sklepów (Aldi, Biedronka, Carrefour, Kaufland, Lidl, Żabka), bez dostępu do ich treści. Po otwarciu jednej z nich pokazuje powiadomienie, gdy jest ważny kupon tego sklepu (raz na każde otwarcie; koniec wizyty rozpoznaje po ekranie głównym albo zgaszeniu ekranu i wtedy może przypomnieć drugi raz). Funkcja jest domyślnie wyłączona. Listę aplikacji trzeba zmieniać razem z `src/utils/tillReminder.ts`.

## Google Play

Wersja dla Google Play ma osobny workflow i osobny klucz, więc nie zmienia pliku APK ze strony. Opis kroków i teksty do
sklepu są w [docs/google-play.md](docs/google-play.md).
