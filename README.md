# Mam plan

Planer wydarzeń: utwórz wydarzenie i dodaj je do Google Calendar, Outlook.com, Microsoft 365 lub Apple Calendar (.ics), albo udostępnij je linkiem. Działa w całości w przeglądarce — bez konta, bez ciasteczek, offline (PWA).

## Rozwój

```sh
npm install
npm run dev      # serwer deweloperski
npm test         # testy logiki kalendarza (Vitest)
npm run lint
npm run build    # tsc + vite build -> dist/
```

Stos: React 19, Vite 8, Tailwind CSS 4, TypeScript, vite-plugin-pwa. Wdrożenie: Netlify (`dist/`, nagłówki w `public/_headers`).

## Struktura

- `src/lib/` — logika bez UI: strefy czasowe (`time.ts`), reguły powtarzania (`recurrence.ts`), model i walidacja wydarzenia (`event.ts`), generator ICS z VTIMEZONE (`ics.ts`), linki do kalendarzy i link udostępniania (`links.ts`)
- `src/components/` — kalendarz miesięczny, edytor powtarzania, okno ustawień
- `src/i18n.ts` — tłumaczenia PL / EN / DE
