# Configurazione Supabase

SGA usa Supabase Auth. Il roster è letto e scritto in una tabella PostgreSQL già esistente, `public.allievi`; gli altri dati applicativi sono conservati in una riga JSONB condivisa in `public.sga_app_data`. Tutti gli utenti autenticati autorizzati accedono agli stessi dati; non creare account pubblici.

I registri franchi giornalieri sono salvati nell'array `franchiSheets` della stessa riga condivisa; non serve creare tabelle o eseguire migrazioni aggiuntive.
I fogli guardie attivo e archiviati sono salvati nella riga condivisa esistente. L'importazione da foto usa OCR nel browser e aggiorna i dati solo dopo la conferma dell'anteprima; l'immagine non viene inviata a Supabase o a servizi OCR. Per scaricare il motore OCR e il modello italiano serve una connessione internet; non servono tabelle o migrazioni aggiuntive.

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
3. In **Authentication → Sign In / Providers → Email** disabilita **Allow new users to sign up**. Crea gli account autorizzati dal pannello **Users** seguendo la procedura qui sotto; non serve abilitare registrazioni pubbliche.
4. In `supabase-config.js` inserisci l'URL del progetto e la relativa publishable key (o anon key legacy). La chiave pubblica è destinata al client; non inserire mai la `service_role` key o altre credenziali private nel sito.
5. Pubblica i file statici e apri SGA tramite HTTPS o `localhost`. L'accesso usa nome utente e password; gli account email preesistenti possono continuare a inserire la loro email.

## Account autorizzati e accesso con username

Supabase Auth accetta email/password per `signInWithPassword`, non uno username arbitrario. SGA converte quindi il nome utente in un alias email deterministico nel dominio riservato e non recapitabile `login.sga.invalid`. `.invalid` è riservato per nomi che devono essere sicuramente non validi nel DNS ([RFC 2606](https://www.rfc-editor.org/rfc/rfc2606)); Supabase Auth controlla il formato email ma non richiede un record MX per l'accesso con password. L'alias non è una casella email e non riceve messaggi.

I nomi utente sono lunghi da 1 a 32 caratteri, iniziano e terminano con una lettera inglese o un numero e possono contenere lettere inglesi, numeri, `_` e `-`. SGA rimuove gli spazi iniziali/finali e normalizza il nome in minuscolo. Per esempio, `M.Rossi` non è valido; `MRossi_7` diventa `mrossi_7@login.sga.invalid`.

Per creare ogni account senza signup pubblico o email reale:

1. Nel Dashboard Supabase apri **Authentication → Users → Add user → Create a new user**. Non scegliere **Send invitation**, perché l'alias non può ricevere email.
2. In **Email address** inserisci l'alias esatto: `<username-normalizzato>@login.sga.invalid` (per esempio `mrossi_7@login.sga.invalid`).
3. Imposta la password direttamente nel campo **User Password** del Dashboard e lascia selezionato **Auto confirm user?**. La schermata di creazione utente conferma l'account senza inviare un'email; la conferma email globale può restare attiva.
4. Comunica username e password alla persona tramite un canale approvato e sicuro, mai in questa chat. Mantieni **Allow new users to sign up** disattivato.

Il login accetta anche l'email completa per mantenere funzionanti gli account Supabase creati prima di questa modifica. Questi account non vengono rinominati né convertiti automaticamente: continuano a usare la loro email e password. L'eventuale passaggio di un account esistente a uno username deve essere pianificato e fatto esplicitamente in Supabase Auth; non cambiare la sua email senza verificare prima l'accesso.

## Pubblicazione su GitHub Pages

SGA è un sito statico: non richiede una build. Dopo aver unito la PR al branch `main`, apri **Settings → Pages**, seleziona **Deploy from a branch**, scegli `main` e la cartella `/(root)`, quindi salva. GitHub mostrerà l'URL quando la pubblicazione sarà pronta; verifica che sia HTTPS e che `index.html`, `app.js`, `style.css`, `supabase-config.js` e l'immagine dello stemma siano serviti dalla root. La publishable key in `supabase-config.js` è pubblica e può essere distribuita; non inserirvi mai una `service_role` key o altri segreti. La pubblicazione non abilita automaticamente l'accesso a Supabase: applica lo schema qui sopra e gestisci gli account autorizzati nel pannello Supabase.

## Roster e dati applicativi

Il roster non è più importato o salvato in `sga_app_data`: SGA legge `id`, `categoria`, `cognome`, `nome` e `matricola` da `public.allievi`, usando `id` come chiave stabile. I campi nullable sono mostrati vuoti nell'interfaccia.

Nuovi allievi ricevono un ID calcolato dall'applicazione e sono creati con `INSERT`; gli aggiornamenti e le eliminazioni sono indirizzati alla riga con quell'ID. SGA non usa `UPSERT` sulla tabella del roster: se un altro utente crea contemporaneamente lo stesso ID, il conflitto viene mostrato e nessuna riga esistente viene sovrascritta.

Se `sga_app_data` o un vecchio file JSON contiene ancora `cadets`, SGA non li inserisce in `allievi`. Usa i record legacy solo per riconciliare i riferimenti di squadre e incarichi: prima abbina gli ID esatti, poi una `matricola` non vuota solo quando è univoca in entrambi gli insiemi. Se un riferimento non è riconciliabile senza ambiguità, la migrazione si interrompe senza salvare modifiche. Dopo una riconciliazione valida, `cadets` viene rimosso dalla riga JSONB con un aggiornamento condizionato alla versione letta. I normali salvataggi JSONB escludono sempre il roster.

Se la riga condivisa non esiste, dopo l'accesso puoi inizializzarla con i valori applicativi vuoti oppure importare un vecchio backup JSON di SGA. Entrambe le opzioni usano `INSERT` sulla sola riga `id = 'shared'`; se la riga è già stata creata, SGA la rilegge senza sovrascriverla. Il roster viene sempre letto da `public.allievi` e non viene modificato da queste operazioni. Un backup può contenere `cadets`: SGA non li inserisce in `allievi`, ma usa i record legacy solo per riconciliare i riferimenti di squadre e incarichi.

Non copiare l'artefatto d'importazione privato nel repository, in un file SQL o in un altro file destinato a GitHub.

La vecchia cache browser viene eliminata soltanto dopo una lettura riuscita dal database; i vecchi file nella cartella `SGA_Dati` non vengono cancellati automaticamente. La rimozione dal codice corrente non riscrive la cronologia: i dati contenuti in commit precedenti restano nella storia Git.

## Sicurezza e funzionamento

- Lo script abilita RLS su entrambe le tabelle, revoca i privilegi a `anon` e `PUBLIC`, e concede accesso applicativo soltanto al ruolo `authenticated`.
- Disattiva le registrazioni pubbliche e gestisci gli account dal pannello Supabase.
- La configurazione client contiene solo URL e chiave pubblica. La sicurezza dei dati dipende dalle policy RLS, non dalla segretezza della chiave.
- Il client invia la password solo a Supabase Auth e la cancella dal campo dopo ogni tentativo; l'applicazione non la salva in `localStorage` o `sessionStorage`. Supabase può conservare localmente i token di sessione, che non sono la password.
- Le modifiche allo stato applicativo vengono inviate al database con un breve debounce. Un errore di rete viene mostrato nell'interfaccia; SGA non salva una seconda copia locale automatica dei dati operativi.
- Il backup JSON scaricato è una copia locale volontaria, non un archivio automatico.
