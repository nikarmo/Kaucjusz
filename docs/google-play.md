# Kaucjusz w Google Play

Wersja dla Google Play powstaje z tego samego kodu, ale z ustawieniem `KAUCJUSZ_PLAY=true`. Plik APK ze strony zostaje
bez zmian.

| Funkcja | APK ze strony | Google Play |
|---|---|---|
| Kupony, skaner, odczyt paragonu, kasa, kopie, terminy | tak | tak |
| Pytanie po podniesieniu telefonu z czytnika | tak | tak |
| Aktualizacje | w aplikacji | przez Google Play |
| Przypomnienie przy kasie (ułatwienia dostępu) | tak | nie |
| Sklep w pobliżu (lokalizacja) | tak | nie |

Własne aktualizacje są w Google Play zabronione. Ułatwienia dostępu wymagają osobnej deklaracji, ekranu zgody i filmu, a
dokładna lokalizacja od 27 stycznia 2027 osobnej deklaracji. Obie funkcje można dodać później, już po pierwszej publikacji.

## 1. Konto

1. Załóż konto na [play.google.com/console](https://play.google.com/console) (jednorazowo 25 USD, konto osobiste).
2. Potwierdź tożsamość dokumentem i telefon z Androidem w aplikacji Play Console.
3. Zanim zatwierdzisz dane, sprawdź, które z nich Google pokaże publicznie przy aplikacji.

## 2. Klucz

Klucz tworzysz raz, na swoim komputerze (potrzebna Java, ma ją np. Android Studio):

```bash
keytool -genkeypair -v -keystore upload.keystore -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
base64 upload.keystore > upload.txt
```

W Windows drugi krok to `certutil -encode upload.keystore upload.txt`, a potem usunięcie z pliku linii `BEGIN` i `END`.

Dodaj w GitHubie (**Settings → Secrets and variables → Actions**) dwa sekrety:

| Nazwa | Wartość |
|---|---|
| `PLAY_UPLOAD_KEYSTORE_BASE64` | cała treść `upload.txt` |
| `PLAY_UPLOAD_KEYSTORE_PASSWORD` | hasło podane przy tworzeniu klucza |

Plik `upload.keystore` i hasło zapisz w menedżerze haseł. Nie wrzucaj ich do repozytorium i nikomu nie wysyłaj. Nie
ustawiaj przy tym sekretów `ANDROID_KEYSTORE_*`, bo zmieniłyby podpis pliku APK ze strony.

## 3. Plik AAB

**Actions → Build Google Play (AAB) → Run workflow**. Po zakończeniu pobierz artefakt `Kaucjusz-google-play-…` i rozpakuj
go. Każde uruchomienie ma wyższy numer wersji, więc plik nadaje się też do kolejnych aktualizacji.

## 4. Aplikacja w Play Console

Utwórz aplikację: nazwa **Kaucjusz**, język polski, aplikacja (nie gra), bezpłatna. Potem wypełnij formularze:

| Formularz | Odpowiedź |
|---|---|
| Polityka prywatności | `https://nikarmo.github.io/Kaucjusz/prywatnosc.html` |
| Dostęp do aplikacji | wszystkie funkcje dostępne bez logowania |
| Reklamy | nie zawiera |
| Bezpieczeństwo danych | nie zbiera i nie udostępnia danych użytkowników |
| Identyfikator wyświetlania reklam | nie używa |
| Ocena treści | narzędzie; na pytania o przemoc, seks, hazard i kontakt między użytkownikami: nie |
| Grupa docelowa | 18 lat i więcej |
| Funkcje finansowe, zdrowie, administracja publiczna, wiadomości | nie dotyczy |
| Kategoria | Narzędzia |

Nazwy i kolejność formularzy mogą się w Play Console trochę różnić. Odpowiadaj według tego, co faktycznie robi aplikacja.

## 5. Opis i grafiki

Krótki opis:

> Kupony z butelkomatów w jednym miejscu: skaner, terminy i kod do kasy.

Pełny opis:

> Kaucjusz pilnuje kuponów z butelkomatów, żeby żaden nie przepadł.
>
> Zeskanuj kod z paragonu albo wybierz jego zdjęcie. Kaucjusz odczyta kod, a gdy się da, także sklep, kwotę i termin
> ważności. Przy kasie pokaże czytelny kod na cały ekran, a potem następny kupon z tego samego sklepu.
>
> Co potrafi:
> • skanuje kody aparatem i odczytuje je ze zdjęć
> • pokazuje, ile masz do odebrania i w którym sklepie
> • przypomina o kuponach, którym kończy się ważność
> • po podniesieniu telefonu z czytnika pyta, czy kasa przyjęła kupon
> • pokazuje podsumowanie zwrotów w każdym miesiącu
> • pozwala wysłać kupon bliskim jako obrazek albo link
> • zapisuje kopię kuponów do pliku
> • działa bez internetu i ma ciemny motyw
>
> Prywatność: kupony zostają na Twoim telefonie. Nie ma konta, reklam ani śledzenia, a zdjęcia paragonów odczytuje sam
> telefon.
>
> Kaucjusz nie jest powiązany z żadną siecią sklepów ani operatorem systemu kaucyjnego. Nazwy sklepów służą tylko do
> oznaczenia kuponów. O przyjęciu kuponu decyduje sklep.

Grafiki są w katalogu [play](play): `ikona-512.png`, `baner-1024x500.png` i zrzuty ekranu telefonu od 1 do 5. Kody na
zrzutach są zmyślone.

## 6. Testy i publikacja

1. Wgraj plik AAB do **testu zamkniętego** i dodaj adresy Google testerów.
2. Nowe konto osobiste potrzebuje co najmniej 12 testerów zapisanych bez przerwy przez 14 dni. Warto zaprosić kilka osób
   więcej, bo ktoś może się wypisać. Testerzy powinni naprawdę używać aplikacji.
3. Po 14 dniach złóż wniosek o dostęp do wersji produkcyjnej. Odpowiedź przychodzi zwykle w ciągu 7 dni.
4. Po zgodzie przenieś wersję do produkcji i wyślij do sprawdzenia.

## Przejście z APK na wersję z Google Play

Obie wersje mają inny podpis, więc jedna nie zaktualizuje drugiej. W starej zapisz **Kopię JSON** poza aplikacją, odinstaluj
ją, zainstaluj Kaucjusza z Google Play i wczytaj kopię.
