# Taskly · Piano per il 31 dicembre 2026

Aggiornato il 29 dicembre. Questo piano integra [l’audit di dicembre](audit/index.html). Le soglie proposte servono a decidere se ampliare la beta. Non rappresentano risultati osservati.

## Prodotto da lanciare

Aprire una beta web con Starter gratuito e abbonamenti facoltativi per studenti universitari italiani che stanno organizzando la sessione invernale. Una promessa da dimostrare con una pagina reale è «Tieni insieme gli appunti di un esame, le attività e il calendario di ripasso».

La prima esperienza dovrebbe consentire di scegliere una pagina modificabile, aggiungere una nota e due attività, pianificarne una e ritrovare tutto alla riapertura. Il test decisivo è capire se una persona torna spontaneamente il giorno successivo per continuare il lavoro.

## Funzioni disponibili nella beta

- **Oggi** è nella Home e in `/dashboard?view=today`. Ordina per scadenza, priorità e stato. «I miei task» e il calendario generale leggono le attività personali e le attività nelle pagine, comprese le checklist. Le viste calendario incorporate mostrano la programmazione della propria pagina. Le pagine bloccate, cifrate, nel cestino o marcate come modelli vengono escluse.
- **Aggiunta rapida** con il pulsante + nella dashboard oppure Ctrl/⌘ + Maiusc + K. Da altre sezioni si apre una nuova scheda. Si può creare una pagina di appunti o scrivere, per esempio, «Ripassare biologia domani».
- **Pianifica con l’AI** usa fino a 20 attività aperte di oggi, scadute o senza data. In alternativa accetta fino a 12.000 caratteri di appunti o di trascrizione. Da Riunioni usare «Rivedi ed estrai attività». Controllare il testo prima di inviarlo e le proposte prima di applicarle. «Pianifica senza AI» distribuisce fino a tre attività al giorno. «Dividi per riga senza AI» propone fino a 20 righe di appunti da selezionare. Entrambe le opzioni funzionano localmente.
- **Sincronizzazione** per pagine e attività personali via API con controllo della revisione. Aggiornamento al ritorno sulla dashboard e ogni 90 secondi quando la scheda è visibile e fuori dall’editor. Le modifiche in conflitto si salvano come copie scegliendo «Conserva entrambe». Le cancellazioni in conflitto vengono annullate. I vecchi client che inviano intere raccolte di pagine o attività a POST `/api/user/data` ricevono 409 e devono aggiornarsi.
- **Offline web** dopo una prima apertura online e il completamento della cache. Verificare su un browser con service worker e archiviazione locale disponibili. La copia contiene pagine e attività personali, non copre il resto dei servizi. Il profilo browser va considerato privato. Gli account diversi non condividono le chiavi. Le attività già locali dello stesso account passano al server. I dati ospite richiedono un trasferimento volontario.
- **Recupero** da Oggi → Cronologia e recupero. Fino a 25 versioni locali, entro circa 400.000 caratteri complessivi, con un intervallo di cinque minuti per elemento. Sono escluse le singole versioni oltre 200.000 caratteri. Si può scegliere un proprio backup JSON Taskly 2.0 fino a 20 MB ed estrarre una pagina o attività per volta come copia. Non ripristina account, abbonamenti o relazioni tra copie. Prima di svuotare lo storage, esportare il JSON da Impostazioni.
- **Abbonamenti Stripe**. In produzione Taskly apre il checkout solo sul dominio ufficiale Vercel con chiave live e webhook abilitato per `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated` e `customer.subscription.deleted`. Il controllo richiede accesso in lettura agli endpoint Stripe. Verificare [lo stato](https://taskly-productivity.vercel.app/api/billing/checkout). Per sospendere le nuove vendite impostare `NEXT_PUBLIC_ENABLE_CHECKOUT=false` e ridistribuire. Il portale e i webhook restano disponibili. In sviluppo usare esclusivamente chiavi e webhook di test con `NEXT_PUBLIC_ENABLE_CHECKOUT=true`.
- **Android**. La release richiede `mobile/android/key.properties` privato con `storeFile`, `keyAlias`, `storePassword` e `keyPassword`. Usare un keystore di distribuzione e conservarne una copia sicura fuori dal repository. La firma di debug non è più usata per la release.

## Calendario proposto

| Quando | Lavoro | Prova per procedere |
| --- | --- | --- |
| 27 dicembre | Integrare il codice, controllare CI e deployment, preparare due account di prova separati. | La produzione serve l’ultima versione e le pagine private sono separate. |
| 28 dicembre | Eseguire i controlli sotto. Configurare il supporto e verificare la ricezione. | Nessun blocco su accesso, recupero, scrittura, rilettura o cancellazione. Arriva una richiesta di supporto. |
| 29 dicembre | Invitare personalmente 10 studenti disponibili. Osservarli mentre organizzano un esame, senza guidarli. | Almeno 8 su 10 completano il percorso entro cinque minuti. Annotare tempi, passaggi saltati e dubbi. |
| 30 dicembre | Correggere il principale ostacolo, ripetere le prove con chi si è bloccato e registrare la demo. | Nessuna perdita di dati. Almeno 5 partecipanti tornano e modificano la pagina dopo 24 ore. |
| 31 dicembre | Se i controlli passano, aprire la beta web con inviti progressivi e presidiare il supporto. | Se ci sono errori bloccanti, continuare solo con il gruppo pilota. Se i pagamenti non sono verificati, escludere il checkout dalla beta prima dell’apertura. |

## Configurazione del 28 dicembre

1. **Vercel**. Il progetto [vertex-9/taskly](https://vercel.com/vertex-9/taskly) serve `taskly-productivity.vercel.app`. Verificati dominio, repository e commit dal deployment di produzione. Configurate in Production le credenziali riservate `XKIRO_API_KEY` e `FORMSUBMIT_TOKEN`, insieme a `XKIRO_CHAT_MODEL=qwen/qwen3.7-flash:free` e `XKIRO_BASE_URL=https://api.xkiro.com/v1`. Ridistribuire dopo una rotazione e ripetere le prove senza stampare i valori. [Gestione delle variabili](https://vercel.com/docs/environment-variables/managing-environment-variables).
2. **Supabase**. Entrare nel progetto che corrisponde a `SUPABASE_URL`. Da SQL Editor eseguire [la verifica di sola lettura](../supabase/verify-launch.sql). Esaminare tabelle mancanti, RLS disattivata ed eventuali permessi di modifica sugli abbonamenti. Se il client ha permessi di modifica sugli abbonamenti, eseguire [la protezione della fatturazione](../supabase/protect-billing.sql) e verificare che `client_update` sia falso e `server_update` vero. La presenza di policy da sola non ne dimostra la correttezza. In Authentication verificare Site URL, redirect a `https://taskly-productivity.vercel.app/login` e [SMTP](https://supabase.com/docs/guides/auth/auth-smtp). Provare il recupero con un indirizzo esterno al team nello stesso browser. Verificare [i backup](https://supabase.com/docs/guides/platform/backups) e provare il ripristino in un ambiente separato.
3. **Google**. Aggiunto il redirect locale di Windows al client OAuth di produzione. La richiesta raggiunge la pagina di accesso Google. Accedere su web e Windows e verificare che entrambi mostrino lo stesso profilo e la stessa pagina.
4. **Assistenza**. FormSubmit ha confermato una prova dopo circa 58 secondi. Il modulo attende fino a 105 secondi per invio. Può riprovare [dal browser](https://formsubmit.co/documentation) solo se il server conferma il rifiuto e la casella è quella pubblica. Nessun secondo invio automatico di email su timeout, limiti o esito ambiguo. Se manca la conferma, il server tenta il salvataggio privato e mostra il riferimento solo dopo la scrittura. Se anche il salvataggio fallisce, il testo resta nel modulo.

**Controllo quotidiano**. Consultare anche [le richieste salvate su Supabase](https://supabase.com/dashboard/project/nlobrgmhxcqelaxxbmtx/editor/42151) prima di rispondere. Una mail in ritardo può riferirsi alla stessa richiesta. Il [setup SQL](../supabase/support-requests.sql) abilita RLS e programma la pulizia giornaliera alle 02:15 UTC delle richieste oltre i 30 giorni. Questa tabella è esclusa dai backup. Su un nuovo progetto applicare il setup separatamente dopo lo schema di base e controllare il processo in Cron.

## Backup locale gratuito su Windows

Il 28 dicembre ho verificato l'esecuzione di `Taskly-Backup` e la decifratura della copia. L'attività parte alle 20 ora locale con la sessione Windows del proprietario. Se il PC è spento, controllare il recupero dell'esecuzione alla riaccensione. Servono rete, PowerShell 7.3 o successivo, cartella di progetto e impostazioni server locali aggiornate. Per reinstallare l'attività dopo uno spostamento, rimuovere prima quella vecchia dall'Utilità di pianificazione e avviare [install-backup.ps1](../scripts/install-backup.ps1) con PowerShell 7.

[Lo script](../scripts/backup-taskly.ps1) legge 17 tabelle intere e gli ultimi 30 giorni di `analytics_events` per contenere il traffico. Confronta chiavi e conteggi, comprime i dati e conserva le ultime 14 copie cifrate con DPAPI in `%LOCALAPPDATA%\Taskly\Backups`. L'esportazione via API usa letture successive. Le tabelle possono cambiare tra le letture. Lo schema incluso viene dal repository. Sono esclusi utenti e credenziali di Auth, file Storage, impostazioni della piattaforma e ripristino a un istante preciso. Monitorare il traffico del piano gratuito e aggiornare lo script quando cambiano le tabelle.

### Verifica e recupero

Aprire PowerShell 7 nella cartella del progetto con lo stesso profilo Windows. Un risultato dell'attività pari a zero indica successo. Controllare anche la data dell'ultima esecuzione e del file.

```powershell
Get-ScheduledTaskInfo -TaskName Taskly-Backup
$ultima = Get-ChildItem "$env:LOCALAPPDATA\Taskly\Backups" -Filter '*.dpapi' | Sort-Object Name -Descending | Select-Object -First 1
$ultima | Select-Object Name,LastWriteTime
.\scripts\backup-taskly.ps1 -Verify $ultima.FullName
```

Per estrarre i JSON, aggiungere a `-Verify $ultima.FullName` l'opzione `-ExportTo` con il percorso di una **nuova cartella su volume cifrato**, esterna al repository. I file estratti sono in chiaro. Ricostruire prima le identità necessarie in un ambiente separato, verificare i riferimenti tra tabelle e provare il recupero lì. Non importare alla cieca in produzione. Per recuperare i dati dopo la perdita del PC o del profilo serve una copia indipendente con chiavi di recupero separate.

## Configurazione dei servizi

1. **Brevo Free**. SMTP attivo su Supabase Auth il 28 dicembre 2026 con mittente verificato, nome Taskly e porta 587. Dopo il salvataggio, verificate le impostazioni ricaricando la dashboard. Il 28 dicembre la registrazione era ancora automatica. Dal 29 dicembre è obbligatorio confermare l’indirizzo email. La richiesta di recupero ha restituito 200 e l'email di Taskly è arrivata tramite Brevo nella posta in arrivo della casella di prova. Il primo link diretto ha restituito un errore di scadenza. Con il nuovo modello in italiano, verificati il recapito, il cambio password dallo stesso browser e il rifiuto di un secondo cambio dallo stesso link. Entrambi gli account temporanei sono stati eliminati. La chiave precedente è disattivata. Per la produzione è preferibile un dominio proprio autenticato. Ruotare la chiave SMTP dedicata prima del 28 dicembre 2027 o se scade dopo 90 giorni di inattività. Seguire la [guida Brevo](https://developers.brevo.com/docs/supabase-smtp-integration) e salvare la chiave soltanto nel campo password di Supabase.
   Per il modello Reset password di Supabase usare il link `https://taskly-productivity.vercel.app/login#recovery={{ .TokenHash }}` con il dominio di produzione. Il frammento viene rimosso dalla barra degli indirizzi. Il server verifica il token al salvataggio della password e mantiene il controllo PKCE nello stesso browser. Riprovare dopo ogni cambio di dominio o provider.

2. **Stripe**. Nel [selettore dell'account](https://docs.stripe.com/sandboxes) di Vertex aprire Sandboxes. Scegliere una sandbox dedicata o crearne una vuota chiamata Taskly Test. Autorizzare l'accesso alla sandbox dal collegamento di gestione del connettore Stripe. Verificare che il connettore mostri un ambiente di prova separato prima di creare tariffe e webhook di test. Non modificare la configurazione reale di Vercel.

## Registrazione verificata il 29 dicembre

In Supabase Auth sono attivi **Allow new users to sign up** e **Confirm email**. Il modello italiano **Confirm sign up** punta a `https://taskly-productivity.vercel.app/register#confirm={{ .TokenHash }}`. Taskly rimuove il frammento dall’indirizzo e usa il codice solo quando il destinatario preme **Conferma email**. Dopo la conferma si accede con la password scelta. Il limite minimo per le nuove password sul web è di otto caratteri.

Test in produzione con un alias Gmail temporaneo. Verificati la schermata di attesa, il blocco del login con password corretta, il reinvio, l’arrivo di entrambe le email, l’assenza di conferma alla sola apertura del link, la conferma esplicita, il rifiuto del riuso e del primo link dopo la conferma, il login, il profilo, l’onboarding, la sessione dopo la ricarica e il logout. Eliminato l’account temporaneo. Nessun dato residuo nelle sette tabelle controllate. Il test Flutter con risposte simulate ha verificato l’avviso di conferma, la cancellazione della password e il ritorno al login. Resta da provare il flusso su dispositivo.

## Pagamenti del 28 dicembre

- Checkout di produzione abilitato su Vertex. Controllati i pulsanti mensili e annuali e i quattro importi di Pro e Business. Una sessione Pro mensile è stata aperta per 5,99 € e fatta scadere senza pagamento. Stripe ha confermato la consegna dell’evento di scadenza. Entrambi i profili di prova sono stati eliminati.
- I test automatici simulano attivazione, rinnovo, pagamento in ritardo, disdetta a fine periodo, cancellazione e successivo riacquisto. Per il ciclo completo in sandbox [usare un orologio di prova](https://docs.stripe.com/billing/testing/test-clocks) in un ambiente separato da produzione, incluso il database.
- [Lo script dei permessi](../supabase/protect-billing.sql) è stato provato due volte su PostgreSQL locale e applicato in produzione. Gli utenti possono modificare il nome. Solo il server può aggiornare l’abbonamento.

## Database e servizi del 28 dicembre

- In produzione le tabelle `meetings` e `integrations` avevano privilegi di lettura anonima e RLS disattivata. Entrambe erano vuote al controllo. Attivata la protezione per proprietario e rimossi i privilegi anonimi. Aggiunti i tre campi mancanti di `meetings`, le tabelle dei commenti e delle menzioni e le due funzioni riservate al server.
- Due profili temporanei hanno confermato il salvataggio della riunione e la separazione fra utenti. In uno spazio di prova con appartenenze predisposte sul database, il commento è stato creato, il lettore ha potuto leggerlo e ha ricevuto 403 in scrittura. Verificate una notifica per commento e una per menzione documento anche dopo due sincronizzazioni. Profili eliminati, zero righe residue nelle nove tabelle controllate.
- Confermati il dominio e il redirect di recupero `/login`. Il piano attuale non include backup nativi automatici. È attivo il backup locale descritto sopra. SMTP personalizzato attivo con Brevo Free. Dopo la configurazione di Vercel, chat, pianificazione ed estrazione di una riunione hanno restituito 200 con contenuti validi e tre richieste conteggiate. Eliminato l’utente di prova. Dopo un rifiuto sul server, la prova finale dal sito ha confermato il recapito. Verificati i permessi della tabella di supporto e lo stato attivo della pulizia pianificata.

## Esito delle prove del 27 dicembre

- Due account temporanei eliminati da Supabase Auth. Verificate zero righe associate in profili, pagine, attività, workspace, membri, riunioni, obiettivi e idee.
- Superati su produzione registrazione senza conferma obbligatoria, accesso, rinnovo sessione, cambio password, logout, separazione degli account, conflitto 409, cestino, ripristino e ricostruzione di una pagina da copia. Il piano Starter ha bloccato l’invito oltre il limite. Per la prova dei ruoli è stata inserita direttamente una sola partecipazione di test. Il lettore non ha potuto scrivere e il membro sì. Checkout disattivato.
- Ricevuta in Gmail l’email di recupero. Verificato separatamente un recupero completo con link generato da Supabase e nuovo accesso. Il percorso con cookie e codice nello stesso browser è coperto da test simulato.
- Il piano AI ha restituito HTTP 502 in produzione. La chiave locale ha ricevuto HTTP 401 dal provider. Il test di salvataggio delle riunioni è simulato. Il callback Google per Windows ha restituito `redirect_uri_mismatch`. Registrare esattamente `http://127.0.0.1:5000/api/auth/google/callback` sul client OAuth indicato da `GOOGLE_CLIENT_ID` in produzione e riprovare dall’app. [Guida Google](https://developers.google.com/identity/protocols/oauth2/web-server).

## Verifiche prima di aprire

- [x] **Distribuzione**. GitHub Actions e Vercel superati. Risposta 200 per `/docs/per-iniziare/download` e `/api/health`. Il secondo endpoint indica soltanto che il server risponde. Tenere disponibile il deployment precedente.
- [x] **Database**. Applicati i permessi di fatturazione e le correzioni a riunioni, integrazioni, commenti e menzioni. Verificata la protezione delle righe su tutte le 18 tabelle previste.
- [ ] **Accesso**. Con account di prova verificare login Google, rinnovo sessione e logout. Consegna, conferma e login con password verificati il 29 dicembre. Controllare che il dominio configurato per `APP_URL` o `NEXT_PUBLIC_SITE_URL` corrisponda alla produzione. Il redirect a `/login` è autorizzato in Supabase. Dopo modifiche a SMTP o al modello, ripetere il recupero nello stesso browser e verificare che il riuso del link sia respinto.
- [ ] **Dati**. Creare una pagina con template, attività incorporata, commento e rientro. Cambiare subito scheda, ricaricare, aprire un secondo dispositivo e verificare i contenuti. Modificare con rete interrotta, riconnettere e verificare il salvataggio. Provare cestino, ripristino e cancellazione definitiva. Cambiare account nello stesso browser. Controllare anche la copia esportata.
- [ ] **Dati precedenti**. Conservare una copia locale prima di cancellare lo storage. Le vecchie chiavi condivise non identificano il proprietario. Restano nel profilo ospite senza importazione automatica. Prima della distribuzione ampia prevedere un’importazione esplicita con anteprima. Provare due schede aperte contemporaneamente sulla stessa pagina e recuperare come copia la seconda modifica.
- [ ] **Team**. Con due account di test verificare aggiunta di un utente già registrato, rifiuto oltre il limite del piano del proprietario, cambio ruolo e sola lettura. Il link privato di una nota non assegna permessi.
- [x] **Supporto**. Dal [modulo pubblico](https://taskly-productivity.vercel.app/support) la prova finale ha mostrato “Messaggio inviato” ed è arrivata una volta in Gmail con Reply-To corretto. Nessun duplicato su Supabase. Con una prova separata senza email il server ha restituito 201 e il riferimento corrispondeva alla riga privata. Il sito usa già l’indirizzo pubblico di Taskly. Per cambiarlo, impostare `SUPPORT_EMAIL` sul server oppure usare il codice alternativo `FORMSUBMIT_TOKEN`, che ha precedenza. Ripetere la verifica dopo eventuali cambi di dominio. Confermare la rotazione del vecchio token Vercel segnalato nella memoria del progetto.
- [x] **AI**. Verificate le tre modalità in produzione dopo la configurazione. Mantenere disponibili le opzioni locali in caso di indisponibilità del provider.
- [ ] **Pagamenti**. In modalità test verificare accesso obbligatorio, doppio clic, annullamento, pagamento, webhook, portale e disdetta. I nuovi totali annuali derivano da 12 × 4,79 € per Pro e 12 × 11,99 € per Business. Importi approvati per Vertex. Controllare separatamente eventuali abbonamenti storici con identificatore annuale e frequenza mensile. Non sono stati migrati.
- [ ] **Dati personali**. Rivedere quali contenuti vengono inviati ai servizi AI, controllare le policy sul database effettivo e fare una prova di ripristino da backup in un ambiente separato. Non inserire dati personali nei test o nel video.

In caso di pagine perse, visibilità fra account o addebiti inattesi, sospendere le nuove iscrizioni alla beta, fermare la promozione, conservare le bozze locali e ripristinare il deployment verificato. Ricontrollare le scritture prima di riaprire.

## Come farla provare

Registrare 45 secondi con dati dimostrativi. Nei primi cinque mostrare il problema di appunti e scadenze sparsi. Nei successivi venti creare la pagina di un esame e incorporare attività e calendario. Nei dieci seguenti completare un’attività e riaprire la pagina. Concludere con l’invito a provare Taskly per il prossimo esame.

Testo proposto per una community che ammette l’autopromozione

> Sto provando Taskly con chi prepara la sessione invernale. In una pagina puoi prendere appunti, aggiungere le cose da ripassare e organizzare il calendario. Cerco studenti che vogliano provarlo con un esame vero e raccontarmi dove si bloccano. La beta web è gratuita.

## Come misurare e cosa sviluppare a gennaio

- **Attivazione**. Contare le persone che completano la prima pagina di studio e ritrovano l’attività dopo averla riaperta. Registrare anche il tempo impiegato. Chiedere quale strumento usavano prima e quale passaggio rifarebbero domani.
- **Ritorno**. [La query del funnel](../supabase/funnel.sql) stima il ritorno dall’ultimo salvataggio e l’attivazione dal numero di pagine. Può non contare chi lavora sempre nella stessa pagina e può contare modifiche automatiche. Valutare il ritorno dopo sette giorni solo per chi ha avuto sette giorni di tempo. Per la coorte del 31 dicembre aspettare almeno il 7 gennaio.
- **Prima priorità**. Verificare la parità tra browser e Flutter su dispositivi fisici. Misurare i conflitti e lavorare sulla fusione delle singole modifiche. Rendere atomiche anche le sostituzioni di idee e obiettivi nel database.
- **Seconda priorità**. Ridurre i passaggi tra appunto, attività con scadenza e piano di oggi. Per ogni modifica confrontare il tempo di completamento e il ritorno con la settimana precedente. Evitare di aggiungere altre viste finché questo percorso crea attrito.
- **Terza priorità**. Validare il piano Pro con chi torna ogni settimana. Preparare Windows dopo il test completo di installer, login Google e badge. Per Android provare su dispositivo fisico e verificare la parità dati. Verificare iOS su macOS prima di promettere una data.

## Verifiche ripetibili

La [CI](../.github/workflows/checks.yml) esegue TypeScript web ed Electron, ESLint, controllo documentazione, test di pagina, [test di sincronizzazione](../scripts/verify-sync.mts) e build web. I test di sincronizzazione utilizzano il vero SDK Supabase con trasporto HTTP simulato. Il test nel browser e le prove con servizi esterni restano separati dalla CI.
