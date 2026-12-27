# Taskly · Piano per il 31 dicembre 2026

Aggiornato il 27 dicembre. Questo piano integra [l’audit di dicembre](audit/index.html). Le soglie proposte servono a decidere se ampliare la beta. Non rappresentano risultati osservati.

## Prodotto da lanciare

Aprire una beta web gratuita a studenti universitari italiani che stanno organizzando la sessione invernale. Una promessa da dimostrare con una pagina reale è «Tieni insieme gli appunti di un esame, le attività e il calendario di ripasso».

La prima esperienza dovrebbe consentire di scegliere una pagina modificabile, aggiungere una nota e due attività, pianificarne una e ritrovare tutto alla riapertura. Il test decisivo è capire se una persona torna spontaneamente il giorno successivo per continuare il lavoro.

## Calendario proposto

| Quando | Lavoro | Prova per procedere |
| --- | --- | --- |
| 27 dicembre | Integrare il codice, controllare CI e deployment, preparare due account di prova separati. | La produzione serve l’ultima versione e le pagine private sono separate. |
| 28 dicembre | Eseguire i controlli sotto. Configurare il supporto e verificare la ricezione. | Nessun blocco su accesso, recupero, scrittura, rilettura o cancellazione. Arriva una richiesta di supporto. |
| 29 dicembre | Invitare personalmente 10 studenti disponibili. Osservarli mentre organizzano un esame, senza guidarli. | Almeno 8 su 10 completano il percorso entro cinque minuti. Annotare tempi, passaggi saltati e dubbi. |
| 30 dicembre | Correggere il principale ostacolo, ripetere le prove con chi si è bloccato e registrare la demo. | Nessuna perdita di dati. Almeno 5 partecipanti tornano e modificano la pagina dopo 24 ore. |
| 31 dicembre | Se i controlli passano, aprire la beta web con inviti progressivi e presidiare il supporto. | Se ci sono errori bloccanti, continuare solo con il gruppo pilota. Se i pagamenti non sono verificati, escludere il checkout dalla beta prima dell’apertura. |

## Verifiche prima di aprire

- [ ] **Distribuzione**. Verificare su Vercel il commit e la build. Aprire `/docs/per-iniziare/download` e `/api/health`. Il secondo endpoint indica soltanto che il server risponde. Tenere disponibile il deployment precedente.
- [ ] **Accesso**. Con account di prova verificare registrazione con conferma, login Google, rinnovo sessione e logout. Controllare che il dominio configurato per `APP_URL` o `NEXT_PUBLIC_SITE_URL` corrisponda alla produzione. Consentire il redirect a `/login` in Supabase e provare il recupero nello stesso browser. Verificare che un link scaduto non confermi il cambio.
- [ ] **Dati**. Creare una pagina con template, attività incorporata, commento e rientro. Cambiare subito scheda, ricaricare, aprire un secondo dispositivo e verificare i contenuti. Modificare con rete interrotta, riconnettere e verificare il salvataggio. Provare cestino, ripristino e cancellazione definitiva. Cambiare account nello stesso browser. Controllare anche la copia esportata.
- [ ] **Dati precedenti**. Conservare una copia locale prima di cancellare lo storage. Le vecchie chiavi condivise non identificano il proprietario. Restano nel profilo ospite senza importazione automatica. Prima della distribuzione ampia prevedere un’importazione esplicita con anteprima. Le schede aperte contemporaneamente sulla stessa pagina richiedono ancora una strategia per i conflitti.
- [ ] **Team**. Con due account di test verificare aggiunta di un utente già registrato, rifiuto oltre il limite del piano del proprietario, cambio ruolo e sola lettura. Il link privato di una nota non assegna permessi.
- [ ] **Supporto**. Configurare `RESEND_API_KEY`, `SUPPORT_EMAIL` e un mittente autorizzato in `RESEND_FROM`. Verificare consegna effettiva e risposta. Confermare la rotazione del vecchio token Vercel segnalato nella memoria del progetto.
- [ ] **Pagamenti**. In modalità test verificare accesso obbligatorio, doppio clic, annullamento, pagamento, webhook, portale e disdetta. I nuovi totali annuali derivano da 12 × 4,79 € per Pro e 12 × 11,99 € per Business. Confermare che questi importi siano voluti. Controllare separatamente eventuali abbonamenti storici con identificatore annuale e frequenza mensile. Non sono stati migrati.
- [ ] **Dati personali**. Rivedere quali contenuti vengono inviati ai servizi AI, controllare le policy sul database effettivo e fare una prova di ripristino da backup in un ambiente separato. Non inserire dati personali nei test o nel video.

In caso di pagine perse, visibilità fra account o addebiti inattesi, sospendere le nuove iscrizioni alla beta, fermare la promozione, conservare le bozze locali e ripristinare il deployment verificato. Ricontrollare le scritture prima di riaprire.

## Come farla provare

Registrare 45 secondi con dati dimostrativi. Nei primi cinque mostrare il problema di appunti e scadenze sparsi. Nei successivi venti creare la pagina di un esame e incorporare attività e calendario. Nei dieci seguenti completare un’attività e riaprire la pagina. Concludere con l’invito a provare Taskly per il prossimo esame.

Testo proposto per una community che ammette l’autopromozione

> Sto provando Taskly con chi prepara la sessione invernale. In una pagina puoi prendere appunti, aggiungere le cose da ripassare e organizzare il calendario. Cerco studenti che vogliano provarlo con un esame vero e raccontarmi dove si bloccano. La beta web è gratuita.

## Come misurare e cosa sviluppare a gennaio

- **Attivazione**. Contare le persone che completano la prima pagina di studio e ritrovano l’attività dopo averla riaperta. Registrare anche il tempo impiegato. Chiedere quale strumento usavano prima e quale passaggio rifarebbero domani.
- **Ritorno**. [La query del funnel](../supabase/funnel.sql) stima il ritorno dall’ultimo salvataggio e l’attivazione dal numero di pagine. Può non contare chi lavora sempre nella stessa pagina e può contare modifiche automatiche. Valutare il ritorno dopo sette giorni solo per chi ha avuto sette giorni di tempo. Per la coorte del 31 dicembre aspettare almeno il 7 gennaio.
- **Prima priorità**. Unificare le attività personali oggi locali, quelle incorporate e quelle del client Flutter. Conservare gli identificatori, rendere visibili le modifiche in attesa, gestire le modifiche simultanee e rendere atomiche le sostituzioni di raccolte nel database.
- **Seconda priorità**. Ridurre i passaggi tra appunto, attività con scadenza e piano di oggi. Per ogni modifica confrontare il tempo di completamento e il ritorno con la settimana precedente. Evitare di aggiungere altre viste finché questo percorso crea attrito.
- **Terza priorità**. Validare il piano Pro con chi torna ogni settimana. Preparare Windows dopo il test completo di installer, login Google e badge. Per Android sostituire la firma di debug in `mobile/android/app/build.gradle.kts:32`, provare su dispositivo fisico e verificare la parità dati. Verificare iOS su macOS prima di promettere una data.

## Verifiche ripetibili

La [CI](../.github/workflows/checks.yml) esegue TypeScript web ed Electron, ESLint, controllo documentazione, test di pagina, [test di sincronizzazione](../scripts/verify-sync.mts) e build web. I test di sincronizzazione utilizzano il vero SDK Supabase con trasporto HTTP simulato. Il test nel browser e le prove con servizi esterni restano separati dalla CI.
