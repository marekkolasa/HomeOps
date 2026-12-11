# Family Ops

Responsywna aplikacja statyczna (Vanilla JS) hostowana na GitHub Pages. Zadania przechowywane są jako XML w osobnym, prywatnym repozytorium GitHub; frontend komunikuje się z nim przez GitHub REST API.

## Konfiguracja repozytorium danych

1. Utwórz prywatne repozytorium GitHub i wgraj do jego katalogu głównego pliki `project.xml`, `tasks_001.xml` oraz `members.xml` z folderu `data-seed/`. Jeśli `members.xml` nie istnieje, aplikacja utworzy go przy dodaniu pierwszej osoby.
2. Repozytorium powinno mieć gałąź `main`. W `project.xml` sekcja `<batches>` zawiera paczki od najnowszej do najstarszej, a atrybut `count` określa liczbę zadań w pliku (maksymalnie 20).
3. Wygeneruj **Fine-grained personal access token** w GitHub: ogranicz dostęp do tego repozytorium i przyznaj **Contents: Read and write**. Token jest używany bezpośrednio przez przeglądarkę do odczytu i zapisu plików.
4. Otwórz wdrożoną stronę, podaj GitHub Owner, nazwę prywatnego repozytorium i PAT. Konfiguracja jest przechowywana w `localStorage` przeglądarki. Używaj zaufanego urządzenia; wylogowanie usuwa zapisany token z tej przeglądarki.
5. W **Ustawieniach** u góry dodaj członków rodziny pojedynczo. Lista jest zapisywana we wspólnym `members.xml`, więc każdy użytkownik repozytorium widzi te same nazwy i może przypisywać je do zadań. Usunięcie nazwy nie zmienia wcześniejszych przypisań w zadaniach. Pole ścieżki projektu domyślnie wskazuje `project.xml`; można wybrać inny plik XML, także w podfolderze, np. `projekty/dom/project.xml`. Zmiana połączenia jest zapisywana dopiero po sprawdzeniu dostępu. Paczki z `<batches>` i `members.xml` są wyszukiwane względem folderu wskazanego pliku projektu.

**Bezpieczeństwo:** statyczny frontend nie ma serwera pośredniczącego, dlatego token nie może być tajny względem osoby korzystającej z tej przeglądarki ani skryptów uruchomionych w jej kontekście. Nie zapisuj tokena w plikach repozytorium, nie wklejaj go do publicznych zgłoszeń i ogranicz jego dostęp wyłącznie do prywatnego repozytorium danych. Dostęp do plików repozytorium kontroluj przez członkostwo i uprawnienia GitHub.

## Format danych

`project.xml` zawiera nazwę, opis i listę `<batch file="tasks_XXX.xml" count="N"/>`. `members.xml` przechowuje wspólną listę nazw jako `<members><member>Ania</member><member>Marek</member></members>`; można ją edytować w ustawieniach, a przy zmianie używany jest SHA pliku, by wykrywać równoległe aktualizacje. Aplikacja ładuje dwie najnowsze paczki równolegle; przycisk „Załaduj starsze zadania” pobiera następną. Pliki paczek zawierają płaską listę `<task>` z polami `id`, `title`, `description`, `status`, `tags`, `predecessor`, `successor`, `related`, opcjonalnym `assignee`, `subtasks`, `create_date`, `end_date` oraz `notes`. `assignee` zawiera nazwę z `members.xml` lub pozostaje pusty; jest widoczny jako kolorowy przycisk na karcie i w szczegółach zadania. Kliknięcie nazwy filtruje zadania przypisane do tej osoby niezależnie od statusu; filtr można usunąć w pasku filtrów. Subtaski są zagnieżdżone w zadaniu jako `<subtasks><subtask done="false"><title>...</title></subtask></subtasks>`; nie mają własnego ID ani nie są osobnymi zadaniami. Można je dodać podczas tworzenia zadania lub w jego szczegółach; przy pustej liście nagłówek checklisty i lista nie są wyświetlane, ale nadal można dodać pierwszy element. Zmiana checklisty zapisuje paczkę nadrzędnego zadania, a karta pokazuje pasek postępu `wykonane/wszystkie`. Starsze XML bez elementów `<assignee>` lub `<subtasks>` są obsługiwane. Wartości list tagów i relacji są rozdzielane przecinkami. Widok „Aktywne” dzieli zadania na kolumny „W trakcie” i „Do zrobienia”; kliknięcie kafelka podsumowania otwiera odpowiednią listę. Pozostałe widoki to „Pomysły” i „Archiwum”.

Po 20 wpisach nowa paczka `tasks_XXX.xml` jest tworzona automatycznie. Zmiany plików wykonywane są przez GitHub Contents API z SHA; przy konflikcie należy odświeżyć dane i ponowić zapis. Operacje GitHub REST API wymagają połączenia z internetem; service worker buforuje jedynie zasoby aplikacji.

## GitHub Pages

Lokalny podgląd przykładowych zadań z `data-seed/` jest dostępny przez `?demo=1` (np. `http://localhost:8000/?demo=1`). Nie wymaga tokena; dodawanie i edycja zadań oraz lista członków działają tymczasowo w pamięci przeglądarki i nie zapisują zmian do XML/GitHuba. **Ustawienia** podglądu pozwalają przetestować dodawanie i usuwanie nazw; w połączonym repozytorium lista jest wspólna dla wszystkich.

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
