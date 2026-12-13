# Configurazione Supabase

SGA usa Supabase Auth. Il roster è letto e scritto in una tabella PostgreSQL già esistente, `public.allievi`; gli altri dati applicativi sono conservati in una riga JSONB condivisa in `public.sga_app_data`. Tutti gli utenti autenticati autorizzati accedono agli stessi dati; non creare account pubblici.

## Schema richiesto e avvio

La tabella `public.allievi` deve esistere prima di eseguire lo script. SGA si aspetta questa struttura, senza modificarla:

```sql
CREATE TABLE public.allievi (
  id bigint NOT NULL PRIMARY KEY,
  categoria text NULL,
  cognome text NULL,
  nome text NULL,
  matricola text NULL
);
```

1. Crea un progetto Supabase e verifica che la sua area geografica e le impostazioni di trattamento siano approvate per i dati personali gestiti da SGA.
2. Nel SQL Editor esegui `supabase/schema.sql`. Lo script configura RLS e i privilegi per `public.allievi` e crea `public.sga_app_data`; non crea né altera colonne o tipi della tabella `allievi`.
3. In Authentication crea un account per ogni persona autorizzata e disabilita le registrazioni pubbliche.
4. In `supabase-config.js` inserisci l'URL del progetto e la relativa publishable key (o anon key legacy). La chiave pubblica è destinata al client; non inserire mai la `service_role` key o altre credenziali private nel sito.
5. Pubblica i file statici e apri SGA tramite HTTPS o `localhost`. L'accesso usa l'email e la password dell'account Supabase.

## Pubblicazione su GitHub Pages

SGA è un sito statico: non richiede una build. Dopo aver unito la PR al branch `main`, apri **Settings → Pages**, seleziona **Deploy from a branch**, scegli `main` e la cartella `/(root)`, quindi salva. GitHub mostrerà l'URL quando la pubblicazione sarà pronta; verifica che sia HTTPS e che `index.html`, `app.js`, `style.css`, `supabase-config.js` e l'immagine dello stemma siano serviti dalla root. La publishable key in `supabase-config.js` è pubblica e può essere distribuita; non inserirvi mai una `service_role` key o altri segreti. La pubblicazione non abilita automaticamente l'accesso a Supabase: applica lo schema qui sopra e gestisci gli account autorizzati nel pannello Supabase.

## Roster e dati applicativi

Il roster non è più importato o salvato in `sga_app_data`: SGA legge `id`, `categoria`, `cognome`, `nome` e `matricola` da `public.allievi`, usando `id` come chiave stabile. I campi nullable sono mostrati vuoti nell'interfaccia.

Nuovi allievi ricevono un ID calcolato dall'applicazione e sono creati con `INSERT`; gli aggiornamenti e le eliminazioni sono indirizzati alla riga con quell'ID. SGA non usa `UPSERT` sulla tabella del roster: se un altro utente crea contemporaneamente lo stesso ID, il conflitto viene mostrato e nessuna riga esistente viene sovrascritta.

Se `sga_app_data` o un vecchio file JSON contiene ancora `cadets`, SGA non li inserisce in `allievi`. Usa i record legacy solo per riconciliare i riferimenti di squadre e incarichi: prima abbina gli ID esatti, poi una `matricola` non vuota solo quando è univoca in entrambi gli insiemi. Se un riferimento non è riconciliabile senza ambiguità, la migrazione si interrompe senza salvare modifiche. Dopo una riconciliazione valida, `cadets` viene rimosso dalla riga JSONB con un aggiornamento condizionato alla versione letta. I normali salvataggi JSONB escludono sempre il roster.

Se la riga condivisa non esiste, la schermata iniziale può importare un vecchio backup o il file iniziale privato, ma soltanto per gli altri dati applicativi: gli allievi contenuti nel file non vengono copiati nella tabella. L'import crea la riga JSONB con `INSERT` e rifiuta una riga già esistente. Non copiare l'artefatto d'importazione nel repository, in un file SQL o in un altro file destinato a GitHub.

La vecchia cache browser viene eliminata soltanto dopo una lettura riuscita dal database; i vecchi file nella cartella `SGA_Dati` non vengono cancellati automaticamente. La rimozione dal codice corrente non riscrive la cronologia: i dati contenuti in commit precedenti restano nella storia Git.

## Sicurezza e funzionamento

- Lo script abilita RLS su entrambe le tabelle, revoca i privilegi a `anon` e `PUBLIC`, e concede accesso applicativo soltanto al ruolo `authenticated`.
- Disattiva le registrazioni pubbliche e gestisci gli account dal pannello Supabase.
- La configurazione client contiene solo URL e chiave pubblica. La sicurezza dei dati dipende dalle policy RLS, non dalla segretezza della chiave.
- Le modifiche allo stato applicativo vengono inviate al database con un breve debounce. Un errore di rete viene mostrato nell'interfaccia; SGA non salva una seconda copia locale automatica dei dati operativi.
- Il backup JSON scaricato è una copia locale volontaria, non un archivio automatico.
