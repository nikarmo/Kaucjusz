# Kaucjusz

Kupony z butelkomatów w jednym miejscu. Skanujesz paragon z automatu, a przy kasie pokazujesz kod z telefonu.

**[Otwórz Kaucjusza w przeglądarce](https://nikarmo.github.io/Kaucjusz/)** · [Pobierz APK na Androida](https://nikarmo.github.io/Kaucjusz/Kaucjusz.apk)

| Zapis po skanie | Kupony i sklep w pobliżu | Kod do kasy | Następny po podniesieniu | Przypomnienia |
|---|---|---|---|---|
| ![Formularz z odczytanym kodem, sklepem, kwotą i terminem oraz przyciskiem zapisu](docs/zapis.png) | ![Lista kuponów i przycisk sklepu, który jest w pobliżu](docs/kupony.png) | ![Kod kreskowy na pełnym ekranie](docs/kasa.png) | ![Kod następnego kuponu z pytaniem, czy kasa przyjęła poprzedni](docs/nastepny.png) | ![Ustawienia przypomnienia przy kasie](docs/przypomnienie.png) |

## Co potrafi

- odczytuje kod, sklep, kwotę i datę z aparatu albo ze zdjęcia, także bez internetu,
- po udanym odczycie zapisuje kupon jednym dotknięciem, a gdy czegoś brakuje, mówi, co uzupełnić ręcznie,
- pilnuje terminów ważności i pokazuje, ile pieniędzy czeka na odbiór,
- jednym dotknięciem sklepu otwiera jego pierwszy kod na całym ekranie, a po włączeniu lokalizacji sam podpowiada sklep w pobliżu,
- pokazuje kod na pełnym ekranie, gotowy dla kasy, a potem pyta, czy kupon został przyjęty,
- wykrywa podniesienie telefonu z czytnika i przechodzi do następnego kuponu z tego samego sklepu, a po włączeniu „Oznaczaj automatycznie” sam oznacza poprzedni po wybranym czasie, z możliwością cofnięcia,
- udostępnia kupon jako obrazek z kodem do kasy albo link do zapisania w Kaucjuszu,
- podsumowuje zwroty w każdym miesiącu i eksportuje kupony do pliku CSV, czyli do arkusza,
- ma jasny i ciemny motyw.

Wersja na Androida dodatkowo przypomina o kończących się kuponach. Może też przypomnieć o kuponie, gdy przy kasie otworzysz aplikację sklepu: Aldi, Biedronka, Carrefour, Kaufland, Lidl lub Żabka.

## Jak zainstalować

- **Android, strona:** otwórz [stronę](https://nikarmo.github.io/Kaucjusz/) w Chrome i dotknij „Zainstaluj”.
- **Android, APK:** pobierz [Kaucjusz.apk](https://nikarmo.github.io/Kaucjusz/Kaucjusz.apk) i zezwól na instalację z tego źródła. Android ostrzega tak przy każdej aplikacji spoza Sklepu Play. Wymaga Androida 8 lub nowszego, a o nowych wersjach powie sama aplikacja.
- **iPhone:** otwórz [stronę](https://nikarmo.github.io/Kaucjusz/) w Safari, dotknij „Udostępnij” i „Do ekranu początkowego”. Linki do kuponów iPhone otwiera zawsze w przeglądarce, która ma osobną listę. Dotknij tam „Skopiuj do apki Kaucjusz”, a w apce: Skanuj → Wpisz kod → „Wklej link”. Zakładka „Aplikacja” podpowiada, jak ustawić przypomnienie przy kasie w Skrótach Apple.

## Prywatność

- Kupony zostają na Twoim urządzeniu. Nie ma konta, reklam ani śledzenia.
- Zdjęcia paragonów odczytuje sam telefon, nie żaden serwer. Kaucjusz ich nie przechowuje.
- Strona i APK są na GitHubie, więc GitHub, jak każdy hosting, widzi adres IP przy ich pobieraniu. Wersja na Androida łączy się z nim też, żeby sprawdzić aktualizacje.
- Android może dołączyć dane aplikacji do kopii zapasowej telefonu na Twoim koncie Google.
- **Aparat** służy tylko do skanowania.
- **Lokalizacja** jest potrzebna tylko do podpowiadania sklepu w pobliżu, domyślnie wyłączonego. Położenie telefon porównuje u siebie z listą sklepów, a Kaucjusz go nie zapisuje ani nie wysyła. Samo ustalanie położenia to usługa telefonu, która może korzystać z serwerów Google lub Apple.
- **Ułatwienia dostępu** są potrzebne tylko do przypomnienia przy kasie, domyślnie wyłączonego. Kaucjusz dowiaduje się wtedy, że otwarto jedną z wymienionych aplikacji sklepów albo ekran główny. Nie widzi ich treści.

## Zrób kopię kuponów

Kupony są tylko w Twoim telefonie. Po odinstalowaniu aplikacji, wyczyszczeniu danych przeglądarki lub zgubieniu telefonu przepadną. W zakładce „Aplikacja” jest „Kopia JSON”, a „Import JSON” przywraca z niej kupony. Gdy uzbiera się 5 ważnych kuponów bez kopii, Kaucjusz o niej przypomni. Można to tam wyłączyć.

## Zgłaszanie problemów

Gdy kod się nie odczytuje, zrób zdjęcie z bliska, z kodem kreskowym i sumą w kadrze. Długi paragon nie musi zmieścić się cały.

[Opisz problem lub pomysł](https://github.com/nikarmo/Kaucjusz/issues/new?template=problem.yml). Zgłoszenia są publiczne, więc **zasłoń na zdjęciach kod kreskowy i numer kuponu**, bo każdy mógłby go użyć.

Odczyt sprawdziliśmy dotąd na prawdziwych paragonach z Aldi, Biedronki i Lidla, dlatego zdjęcia z innych sklepów są szczególnie pomocne. Kaucjusz podpowiada typowy termin ważności, ale rozstrzyga to, co wydrukowano na kuponie.

## Dla programistów

React, TypeScript, Vite i Capacitor.

```bash
npm ci
npm run dev    # http://localhost:3000
npm test
npm run lint
```

Budowanie APK opisuje [ANDROID_BUILD.md](ANDROID_BUILD.md). Listę sklepów w pobliżu odświeża `scripts/update-stores.py`.

Położenie sklepów pochodzi z [Overture Maps](https://overturemaps.org), Places, głównie na licencji [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/), częściowo CC0 i Apache 2.0. Lista jest odsiana i zaokrąglona.

---

Kaucjusz to prywatny projekt, niezwiązany z żadną z wymienionych sieci sklepów. Ich nazwy należą do właścicieli.
