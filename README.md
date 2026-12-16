# Quadro

Banco di sound design per Pier Luigi Zanni. Si carica un video e Quadro costruisce effetti allineati ai tagli e alle scene, più una musica strumentale. Si mescola tutto su una timeline e si esporta l’audio, o il video con la nuova colonna.

Tutto il suono è generato in locale. Non serve una chiave API.

## Requisiti

- Node.js 18 o successivo
- [ffmpeg](https://ffmpeg.org) e ffprobe nel `PATH`

Su Debian o Ubuntu: `sudo apt install ffmpeg`

## Avvio

Dalla cartella del progetto:

```bash
npm start
```

Poi apri [http://localhost:4177](http://localhost:4177).

`npm start` esegue `node server.js`. Non ci sono dipendenze da installare. La porta si cambia con la variabile `PORT`.

## Uso

1. Trascina un video MP4, MOV o WEBM, oppure usa **Carica il video di prova** (dieci secondi, quattro inquadrature e un lampo).
2. Controlla l’anteprima e premi **Genera sound design e musica**.
3. Nel mixer ogni suono è una traccia, insieme alla musica e all’audio originale del video.
4. Per ogni traccia: volume, muto, solo, panoramica. Sulla timeline si sposta un clip trascinandolo e lo si accorcia dai bordi. **Cambia** lo sostituisce con un suono della libreria o con un file caricato. **Elimina** toglie la traccia. Il tasto Canc toglie il clip selezionato.
5. **Esporta audio WAV** scrive il mix. **Esporta video MP4** rimette quel mix sul video.

La barra spaziatrice avvia e ferma la riproduzione. Il video in mixer è muto: l’audio esce dalle tracce, così l’originale non suona due volte.

## Cosa è procedurale

Niente viene da un modello esterno o da una libreria di campioni registrati.

- **Tagli.** ffmpeg con `select=gt(scene,0.30)` segna i cambi di inquadratura netti e il loro punteggio.
- **Luce e movimento.** I fotogrammi sono ridotti a 64×36 in grigio, circa 8 al secondo. La luminosità è la media dei pixel. Il movimento è la differenza media rispetto al fotogramma precedente. I picchi di movimento lontani dai tagli, e le scene che restano in moto, ricevono passi o whoosh.
- **Effetti.** Oscillatori, rumore e filtri: impatti (corpo tonale più transiente), boom, metallo, whoosh (rumore in passa-banda che sale e atterra sul taglio), salita, passi, ambienti (drone e rumore colorato, diversi se la scena è buia, tesa, ariosa o in movimento).
- **Musica.** Solo strumenti sintetici. Il tempo in BPM è l’intervallo mediano tra i tagli, raddoppiato o dimezzato finché sta tra 74 e 148, così un taglio ogni due secondi e mezzo diventa circa un giro di battuta. Il modo è minore se il video è scuro, maggiore se è luminoso, dorico se è misto. Accordi, densità di batteria e registro della melodia cambiano con la luce, il movimento e la durata di ogni scena. Un colpo della musica cade anche sul taglio, insieme all’effetto.

La libreria del pulsante **Cambia** è lo stesso sintetizzatore, con durate fisse.

## Limiti di questa versione

- Non riconosce oggetti né azioni (una porta, un passo vero, un’auto). Un movimento piccolo o una dissolvenza lenta possono non produrre un effetto, o non risultare come taglio.
- La soglia di scena è 0.30: i tagli netti sì, le dissolvenze spesso no. Se i tagli sono più di 24 si tengono i più marcati.
- Il movimento è una media sul fotogramma intero, non un tracciamento. La compressione video può sembrare movimento.
- La musica è un abbozzo algoritmico, non una composizione. Niente voce. Niente automazione di volume nel tempo, né annulla.
- Video fino a 15 minuti e 250 MB. Su un video lungo la sintesi ci mette di più, perché ogni ambiente dura quanto la sua scena.
- L’export video copia il codec quando può (H.264 in MP4) e ricodifica in H.264 se la copia fallisce, per esempio con alcuni WebM. L’audio del file esportato è AAC. Il WAV del mix è PCM 44,1 kHz stereo.
- Se il video non ha audio, la traccia originale è silenzio.

## Prova automatica

```bash
npm test
```

Genera il video di prova, controlla tagli, effetti sui tagli, musica, spostamento di un clip nell’export, muto, sostituzione dalla libreria, WAV e MP4.
