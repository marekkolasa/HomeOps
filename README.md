# Family Ops

Responsywna aplikacja statyczna (Vanilla JS) hostowana na GitHub Pages. Zadania przechowywane są jako XML w osobnym, prywatnym repozytorium GitHub; frontend komunikuje się z nim przez GitHub REST API.

## Konfiguracja repozytorium danych

1. Utwórz prywatne repozytorium GitHub i wgraj do jego katalogu głównego pliki `project.xml`, `tasks_001.xml`, `members.xml`, `push_config.xml`, `push_subscriptions.xml` oraz `push_state.xml` z folderu `data-seed/`. Jeśli `members.xml` lub pliki push nie istnieją, aplikacja utworzy je przy pierwszym zapisie; workflow utworzy `push_state.xml` podczas pierwszego uruchomienia.
2. Repozytorium powinno mieć gałąź `main`. W `project.xml` sekcja `<batches>` zawiera paczki od najnowszej do najstarszej, a atrybut `count` określa liczbę zadań w pliku (maksymalnie 20).
3. Wygeneruj **Fine-grained personal access token** w GitHub: ogranicz dostęp do tego repozytorium i przyznaj **Contents: Read and write**. Token jest używany bezpośrednio przez przeglądarkę do odczytu i zapisu plików.
4. Otwórz wdrożoną stronę, podaj GitHub Owner, nazwę prywatnego repozytorium i PAT. Konfiguracja jest przechowywana w `localStorage` przeglądarki. Używaj zaufanego urządzenia; wylogowanie usuwa zapisany token z tej przeglądarki.
5. W **Ustawieniach** u góry dodaj członków rodziny pojedynczo. Lista jest zapisywana we wspólnym `members.xml`, więc każdy użytkownik repozytorium widzi te same nazwy i może przypisywać je do zadań. Usunięcie nazwy nie zmienia wcześniejszych przypisań w zadaniach. Pole ścieżki projektu domyślnie wskazuje `project.xml`; można wybrać inny plik XML, także w podfolderze, np. `projekty/dom/project.xml`. Zmiana połączenia jest zapisywana dopiero po sprawdzeniu dostępu. Paczki z `<batches>` oraz pliki ustawień i subskrypcji są wyszukiwane względem folderu wskazanego pliku projektu.

**Bezpieczeństwo:** statyczny frontend nie ma serwera pośredniczącego, dlatego token nie może być tajny względem osoby korzystającej z tej przeglądarki ani skryptów uruchomionych w jej kontekście. Nie zapisuj tokena w plikach repozytorium, nie wklejaj go do publicznych zgłoszeń i ogranicz jego dostęp wyłącznie do prywatnego repozytorium danych. Dostęp do plików repozytorium kontroluj przez członkostwo i uprawnienia GitHub.

## Format danych

`project.xml` zawiera nazwę, opis, `<last_task_number>N</last_task_number>` (ostatni przydzielony numer) i listę `<batch file="tasks_XXX.xml" count="N"/>`. Nowe ID są przydzielane kolejno jako `T-0001`, `T-0002` itd.; zero jest dopełniane z lewej do czterech cyfr, a dalsze numery mogą mieć więcej cyfr. W ustawieniach można uruchomić **Uporządkuj ID zadań**: aplikacja odczyta wszystkie paczki, pokaże liczbę zadań i po potwierdzeniu zmieni ich ID od najstarszej paczki do najnowszej, zachowując kolejność zadań w każdym pliku. Odwołania w `predecessor`, `successor` i `related` są przepisywane zgodnie z mapowaniem. Zmiany wszystkich plików zadań i `project.xml` są wysyłane jako jeden commit Git; przed zapisem aplikacja sprawdza, czy pliki nie zmieniły się równolegle. Powiązania do brakujących ID pozostają bez zmian, a duplikaty ID blokują operację.

`members.xml` przechowuje wspólną listę nazw jako `<members><member>Ania</member><member>Marek</member></members>`; można ją edytować w ustawieniach, a przy zmianie używany jest SHA pliku, by wykrywać równoległe aktualizacje. Aplikacja ładuje dwie najnowsze paczki równolegle; przycisk „Załaduj starsze zadania” pobiera następną. Pliki paczek zawierają płaską listę `<task>` z polami `id`, `title`, `description`, `status`, `tags`, `predecessor`, `successor`, `related`, opcjonalnym `assignee`, `subtasks`, `create_date`, `end_date` oraz `notes`. Relacje wybiera się przez wyszukiwarkę po ID lub tytule; „Szukaj w kolejnej paczce” stopniowo dociąga starsze zadania, zamiast wczytywać wszystko od razu. Poprzednik i następnik aktualizują się wzajemnie, podobnie jak relacja „Powiązane”; zmiany wielu paczek są zapisywane jednym commitem Git. `assignee` zawiera nazwę z `members.xml` lub pozostaje pusty; jest widoczny jako kolorowy przycisk na karcie i w szczegółach zadania. Kliknięcie nazwy filtruje zadania przypisane do tej osoby niezależnie od statusu; filtr można usunąć w pasku filtrów. Subtaski są zagnieżdżone w zadaniu jako `<subtasks><subtask done="false"><title>...</title></subtask></subtasks>`; nie mają własnego ID ani nie są osobnymi zadaniami. Można je dodać podczas tworzenia zadania lub w jego szczegółach; przy pustej liście nagłówek checklisty i lista nie są wyświetlane, ale nadal można dodać pierwszy element. Zmiana checklisty zapisuje paczkę nadrzędnego zadania, a karta pokazuje pasek postępu `wykonane/wszystkie`. Starsze XML bez elementów `<assignee>` lub `<subtasks>` są obsługiwane. Wartości list tagów i relacji są rozdzielane przecinkami. Widok „Aktywne” dzieli zadania na kolumny „W trakcie” i „Do zrobienia”; kliknięcie kafelka podsumowania otwiera odpowiednią listę. Pozostałe widoki to „Pomysły” i „Archiwum”.

Po 20 wpisach nowa paczka `tasks_XXX.xml` jest tworzona automatycznie. Zmiany plików wykonywane są przez GitHub REST API z kontrolą SHA; przy konflikcie należy odświeżyć dane i ponowić zapis. Operacje GitHub REST API wymagają połączenia z internetem; service worker buforuje jedynie zasoby aplikacji.

## GitHub Pages

Lokalny podgląd przykładowych zadań z `data-seed/` jest dostępny przez `?demo=1` (np. `http://localhost:8000/?demo=1`). Nie wymaga tokena; dodawanie i edycja zadań oraz lista członków działają tymczasowo w pamięci przeglądarki i nie zapisują zmian do XML/GitHuba. **Ustawienia** podglądu pozwalają przetestować dodawanie i usuwanie nazw; w połączonym repozytorium lista jest wspólna dla wszystkich.

## Powiadomienia Web Push (opcjonalnie)

Powiadomienia są domyślnie wyłączone. Każde urządzenie osobno włącza subskrypcję i wybiera kategorie: nowe zadania, zakończone zadania, przypisania do wskazanych członków rodziny oraz podsumowanie planu. Wydarzenia o zadaniach są grupowane i sprawdzane raz na godzinę; jedno urządzenie dostaje tylko kategorie, które włączyło. Podsumowanie można włączyć dla codziennych przypomnień albo wybranych dni tygodnia i ustawić godzinę. Workflow sprawdza godzinę raz na godzinę, więc dostarczenie może być opóźnione do kolejnego uruchomienia. Preferencje i subskrypcje urządzeń są zapisywane wyłącznie w prywatnym repozytorium danych (`push_subscriptions.xml`). Publiczny klucz VAPID należy wpisać bezpośrednio w element `<public_key>` pliku `push_config.xml`; frontend go stamtąd odczytuje. Prywatny klucz VAPID pozostaje sekretem GitHub Actions. Endpoint subskrypcji jest technicznym adresem usługi push przeglądarki i jest potrzebny do dostarczenia powiadomienia. Nie jest wysyłany do żadnej usługi Family Ops ani zewnętrznego backendu autora aplikacji.

Do wysyłania powiadomień potrzebny jest zaplanowany workflow w **prywatnym repozytorium danych**:

1. Skopiuj z repozytorium frontendu do prywatnego repozytorium danych katalogi `data-seed/.github/workflows/` i `data-seed/scripts/` oraz pliki `push_config.xml`, `push_subscriptions.xml` i `push_state.xml`. Workflow oczekuje, że `scripts/family-ops-notifications.mjs` będzie w katalogu głównym repozytorium.
2. Wygeneruj parę VAPID, np. lokalnie poleceniem `npx --yes web-push@3.6.7 generate-vapid-keys`. W **Settings → Secrets and variables → Actions** prywatnego repozytorium dodaj sekrety `VAPID_PRIVATE_KEY` (wartość private key) i `VAPID_SUBJECT` (np. `mailto:admin@example.com`). Klucz prywatny nigdy nie trafia do XML ani frontendu.
3. W pliku `push_config.xml` w prywatnym repozytorium wpisz publiczny klucz VAPID wewnątrz `<public_key>...</public_key>` i zapisz zmianę. Nie umieszczaj tam klucza prywatnego. W tym samym repozytorium otwórz **Actions** i włącz workflows, jeśli GitHub o to poprosi.
4. W ustawieniach wybierz kategorie powiadomień. Dla przypisań wskaż jednego lub więcej członków rodziny; dla podsumowania wybierz „Codziennie” albo konkretne dni tygodnia, godzinę i zapisz ustawienia. Kliknięcie **Włącz powiadomienia na tym urządzeniu** poprosi o systemową zgodę. Preferencje każdego urządzenia są niezależne. Aby wycofać zgodę i usunąć subskrypcję z repo, użyj **Wyłącz na tym urządzeniu**. Można też zapisać istniejącą subskrypcję z wyłączonymi wszystkimi kategoriami — urządzenie nie będzie wtedy otrzymywać powiadomień.
5. Workflow uruchamia się raz na godzinę, porównuje aktualny plan z poprzednim przetworzeniem i grupuje nowe zadania, zakończenia oraz przypisania. Podsumowanie pomija liczniki kategorii, których aktualnie nie ma, i zachęca do zaplanowania kolejnego okresu. `push_state.xml` przechowuje punkt odniesienia, a `push_subscriptions.xml` datę ostatniego podsumowania dla każdego urządzenia.

Jeśli plik projektu znajduje się w podfolderze, ustaw w **Settings → Secrets and variables → Actions → Variables** zmienną `FAMILY_OPS_PROJECT_PATH` na jego ścieżkę, np. `projekty/dom/project.xml`. Pliki `push_config.xml`, `push_subscriptions.xml` i `push_state.xml` oraz paczki zadań muszą leżeć obok tego projektu; skrypt powiadomień jest w katalogu głównym.

Harmonogram GitHub Actions może być opóźniony lub pominięty przy dużym obciążeniu GitHuba — przypomnienia nie są gwarantowane co do minuty, a zdarzenia oczekują na kolejne godzinne uruchomienie. Prywatne repozytoria podlegają limitom minut Actions. Web Push wymaga zgody użytkownika oraz obsługującej go przeglądarki; na iOS/iPadOS wymagane jest dodanie strony do ekranu początkowego. Powiadomienia dostarcza usługa push przeglądarki, a nie serwer Family Ops.

W repozytorium publicznego frontendu otwórz **Settings → Pages**, wybierz **Deploy from a branch**, gałąź `main` i katalog `/ (root)`, a następnie zapisz. Możesz też aktywować Pages z GitHub CLI:

```sh
gh api --method POST repos/OWNER/FRONTEND_REPO/pages \
  -f 'source[branch]=main' \
  -f 'source[path]=/'
```

W razie komunikatu, że Pages już skonfigurowano, sprawdź lub ustaw źródło poleceniem:

```sh
gh api --method PUT repos/OWNER/FRONTEND_REPO/pages \
  -f 'source[branch]=main' \
  -f 'source[path]=/'
```

Wdrożenie wymaga `index.html`, `manifest.json`, `icon.svg` i `sw.js` w katalogu głównym publicznego repozytorium.
