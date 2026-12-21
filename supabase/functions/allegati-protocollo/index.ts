// Supabase Edge Function – allegati-protocollo
// I documenti del protocollo vivono su GOOGLE DRIVE, dentro al vault.
//
// ⚠️ IL PROTOCOLLO NON È UN CONTENITORE, È UNA MAPPA.
// I documenti protocollati non restano in una cartella del protocollo:
// vengono smistati dove devono stare, come tutto il resto del second
// brain — il preventivo firmato nell'asseverazione di quell'impresa, la
// circolare in 3_RISORSE. Il protocollo serve a sapere DOVE sono finiti.
//
// ⚠️ IL FILE TIMBRATO NASCE ACCANTO ALL'ORIGINALE.
// Se si timbra un documento già archiviato, il timbrato si crea nella
// STESSA cartella dell'originale (si passa `parent_id`) e non si sposta
// niente: il documento sta dove le regole di smistamento hanno deciso,
// e il timbro non è una ragione per spostarlo.
// Solo ciò che non è ancora stato processato finisce in
// 00_INBOX/_protocollo, che è una zona d'attesa da svuotare.
//
// Funziona perché spostando un file dentro Drive **l'id non cambia**:
// lo smistamento non rompe nessun link.
//
// Azioni (POST JSON):
//   { action:'upload',   codice, filename, mime_type, base64, parent_id? }
//   { action:'upload_inizia', codice, filename, mime_type, totale, parent_id? } → sessione (21/12/2026)
//   { action:'upload_pezzo',  sessione, offset, totale, base64 }               → un pezzo del file
//   { action:'download', drive_file_id }
//   { action:'dove',     drive_file_id }
//   { action:'sfoglia',  parent_id? , cerca? }   → naviga le cartelle
//   { action:'cartella', percorso }               → risolve '2_AREE/Enti/...' in un id
//   { action:'crea_cartella', parent_id, nome }   → crea o ritrova una sottocartella
//   { action:'agganci',  codice }                 → i file che portano il protocollo nel nome
//   { action:'delete',   drive_file_id }          → cestino, non cancella
//   { action:'rinomina', drive_file_id, nome }    → cambia il solo nome (21/12/2026)
//
// ⚠️ CHI PUO' CHIAMARLA (14/09/2026). verify_jwt=true NON basta: la chiave
// anon e' un JWT valido e sta in chiaro nel repository pubblico, e con lei
// si sfogliava, scaricava e cestinava qualunque file del Drive dell'ente.
// Ora serve un utente autenticato che sia personale dell'ente: segreteria,
// Direttore (approva e deposita le autorizzazioni), coordinatore, tecnici
// (gruppo di verifica nell'app asseverazione). Il cestino, che dalle app
// usa solo la segreteria (cestina in js/drive.js), resta alla segreteria.
// I ruoli li dice il database, eseguiti COME l'utente: con la sola chiave
// anon le funzioni rispondono errore, e l'errore vale «no».
//
// ⚠️ L'AMMINISTRAZIONE (16/09/2026) non è «personale»: entra solo per i
// mandati di pagamento. Può leggere un file di cui conosce l'id (il PDF del
// mandato, la firma), risolvere la cartella delle fatture dei tecnici e
// depositarci il mandato col visto. Niente sfoglia, agganci né cestino:
// il Drive dell'ente non si naviga da lì.
//
// Secret: GOOGLE_SERVICE_ACCOUNT_JSON (lo stesso di allegati-ass)
//         DRIVE_PROTOCOLLO_FOLDER_ID facoltativo

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

import { getAccessToken } from '../_shared/google.ts'
// (audit 05/09/2026: il token Google viene dal modulo condiviso, non piu' copiato qui)

const RUOLI_PERSONALE = [
  'is_personale', 'is_segreteria', 'is_direttore', 'is_coordinatore',
  'a_is_office_or_coordinator', 'a_is_asseveratore', 'is_amministrazione',
]
const AZIONI_AMMINISTRAZIONE = ['download', 'cartella', 'crea_cartella', 'upload', 'upload_inizia', 'upload_pezzo']

/* null = chiamante ammesso; altrimenti la risposta di rifiuto */
async function rifiuto(req: Request, action: string): Promise<Response | null> {
  const nega = (status: number, error: string) => new Response(JSON.stringify({ error }), {
    status, headers: { 'Content-Type': 'application/json', ...CORS },
  })
  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return nega(401, 'accesso non autorizzato')
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  /* la chiave anon non ha un utente dietro: qui si ferma */
  const { data: u, error: eu } = await sb.auth.getUser()
  if (eu || !u?.user?.email) return nega(401, 'accesso non autorizzato')

  const esiti = await Promise.all(RUOLI_PERSONALE.map(async (f) => {
    const { data, error } = await sb.rpc(f)
    return !error && data === true
  }))
  const ha = (f: string) => esiti[RUOLI_PERSONALE.indexOf(f)]
  if (!esiti.some(Boolean)) return nega(403, "utente non abilitato ai documenti dell'ente")
  const soloAmministrazione = ha('is_amministrazione') &&
    !RUOLI_PERSONALE.filter((f) => f !== 'is_amministrazione').some(ha)
  if (soloAmministrazione && !AZIONI_AMMINISTRAZIONE.includes(action)) {
    return nega(403, "l'Amministrazione accede ai soli documenti dei mandati di pagamento")
  }
  if (action === 'delete' && !ha('is_segreteria')) {
    return nega(403, 'solo la segreteria può spostare documenti nel cestino')
  }
  if (action === 'rinomina' && !ha('is_segreteria')) {
    return nega(403, 'solo la segreteria può rinominare i documenti')
  }
  return null
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const pulito = (s: string) => String(s || '').replace(/[\\/:*?"<>|]/g, '_').trim()

async function findFolder(token: string, name: string, parentId: string | null): Promise<string | null> {
  let q = `name = '${esc(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  if (parentId) q += ` and '${parentId}' in parents`
  const u = 'https://www.googleapis.com/drive/v3/files?' +
    new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '5' })
  const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
  const d = await r.json()
  if (d.error) throw new Error('Ricerca cartella fallita: ' + JSON.stringify(d.error))
  return d.files?.[0]?.id ?? null
}

async function createFolder(token: string, name: string, parentId: string): Promise<string> {
  const r = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] }),
  })
  const d = await r.json()
  if (!d.id) throw new Error('Creazione cartella fallita: ' + JSON.stringify(d))
  return d.id
}

const cache = new Map<string, string>()

/* La zona d'attesa: 00_INBOX/_protocollo. Non e' l'archivio, e il nome
   lo dice. Ci finisce SOLO cio' che non e' ancora stato processato. */
async function zonaAttesa(token: string): Promise<string> {
  const envId = Deno.env.get('DRIVE_PROTOCOLLO_FOLDER_ID')
  if (envId) return envId
  const c = cache.get('__attesa')
  if (c) return c
  /* 00_INBOX si cerca PRIMA dentro la radice del Drive, che e' dove sta il
     vault, e solo se li' non c'e' la si cerca dappertutto. Cercarla subito
     dappertutto sembra piu' comodo ma prende la prima che capita: il
     14/09/2026 e' finita dentro Drive la copia di un worktree git
     (.claude/worktrees/…/00_INBOX) e da allora gli allegati dei protocolli
     venivano depositati li', fuori dal vault (2580 e 2582, tre file).
     Stessa logica gia' usata da risolviCartella per i percorsi.          */
  const inbox = (await findFolder(token, '00_INBOX', 'root'))
    ?? (await findFolder(token, '00_INBOX', null))
  if (!inbox) throw new Error('Cartella 00_INBOX non trovata su Drive')
  let id = await findFolder(token, '_protocollo', inbox)
  if (!id) id = await createFolder(token, '_protocollo', inbox)
  cache.set('__attesa', id)
  return id
}

/* In che cartella si trova adesso un file, risalendo fino alla radice.
   Rende il protocollo una mappa, e dice anche in quale cartella far
   nascere il timbrato. */
async function percorso(token: string, fileId: string) {
  const r = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,parents,trashed,webViewLink`,
    { headers: { Authorization: `Bearer ${token}` } })
  const f = await r.json()
  if (f.error) throw new Error('File non leggibile: ' + JSON.stringify(f.error))

  const pezzi: string[] = []
  let padre = f.parents?.[0]
  const primoPadre = padre ?? null
  let giri = 0
  while (padre && giri++ < 12) {
    let nome = cache.get('nome:' + padre)
    let nonno: string | undefined = cache.get('padre:' + padre)
    if (!nome) {
      const rr = await fetch(
        `https://www.googleapis.com/drive/v3/files/${padre}?fields=id,name,parents`,
        { headers: { Authorization: `Bearer ${token}` } })
      const d = await rr.json()
      if (d.error) break
      nome = d.name
      nonno = d.parents?.[0]
      cache.set('nome:' + padre, nome!)
      if (nonno) cache.set('padre:' + padre, nonno)
    }
    pezzi.unshift(nome!)
    padre = nonno
  }
  return {
    nome: f.name,
    cestinato: !!f.trashed,
    cartella: pezzi.join(' / '),
    parent_id: primoPadre,
    drive_url: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
  }
}

/* Il nome del file col codice del protocollo in coda (vedi «upload»):
   lo stesso per il caricamento in un colpo e per quello a pezzi. */
function nomeSicuro(filename: string, codice: string): string {
  const nudo = pulito(filename)
  const cod = pulito(codice)
  const sigla = /^prot_/i.test(cod) ? cod : `Prot_${cod}`
  const punto = nudo.lastIndexOf('.')
  return !cod || nudo.includes(cod) ? nudo
    : punto > 0 ? `${nudo.slice(0, punto)}_${sigla}${nudo.slice(punto)}` : `${nudo}_${sigla}`
}

/* Una sessione di caricamento a pezzi è un indirizzo di Google, e solo
   quello: la funzione non deve diventare un tramite verso altri siti. */
const SESSIONE_RE = /^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\?[^\s]*upload_id=[A-Za-z0-9_-]+/
/* I pezzi devono essere multipli di 256 KiB (tranne l'ultimo), lo vuole Drive */
const PEZZO_MIN = 256 * 1024
const PEZZO_MAX = 8 * 1024 * 1024

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
function bytesToB64(bytes: Uint8Array): string {
  let s = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(s)
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')

    /* Prima chi chiama, poi il token Google: un anonimo non deve arrivare
       nemmeno a far firmare le credenziali del service account. */
    const no = await rifiuto(req, action)
    if (no) return no

    const SA_JSON = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')
    if (!SA_JSON) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON non configurato')
    const token = await getAccessToken(JSON.parse(SA_JSON))

    if (action === 'upload') {
      const { codice, filename, mime_type, base64, parent_id } = body
      if (!base64 || !filename) throw new Error('filename/base64 mancanti')

      /* Se chi chiama sa gia' dove va (il timbrato accanto al suo
         originale), si usa quella cartella. Altrimenti zona d'attesa. */
      const folderId = parent_id || await zonaAttesa(token)
      const inAttesa = !parent_id

      /* Il codice del protocollo entra nel NOME, non nella cartella:
         cosi' il file resta riconoscibile ovunque venga smistato.
         Va IN CODA, prima dell'estensione e col prefisso «Prot_», come
         vuole la convenzione del vault (data in testa, protocollo in coda):
         `2026_10_07_COMU_…_ottobre-2026_Prot_26-27_0011.pdf`. Fino al
         09/10/2026 andava in testa (`Prot_26-27_0011_2026_10_07_…`,
         `2555-out_2026_09_07_…`) e i file erano da rinominare a mano
         (deciso dall'utente, rianalisi R064). Gli agganci lo trovano anche
         in coda, perche' e' preceduto da «Prot». */
      const safeName = nomeSicuro(filename, codice)
      const fileBytes = b64ToBytes(base64)
      const boundary = '-------DocumentoProtocollo'
      const metadata = JSON.stringify({ name: safeName, parents: [folderId] })
      const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`
      const dataPart = `--${boundary}\r\nContent-Type: ${mime_type || 'application/octet-stream'}\r\n\r\n`
      const endPart = `\r\n--${boundary}--`
      const metaBytes = new TextEncoder().encode(metaPart)
      const headBytes = new TextEncoder().encode(dataPart)
      const endBytes = new TextEncoder().encode(endPart)
      const payload = new Uint8Array(metaBytes.length + headBytes.length + fileBytes.length + endBytes.length)
      let off = 0
      payload.set(metaBytes, off); off += metaBytes.length
      payload.set(headBytes, off); off += headBytes.length
      payload.set(fileBytes, off); off += fileBytes.length
      payload.set(endBytes, off)

      const upRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
        { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body: payload })
      const upData = await upRes.json()
      if (!upData.id) throw new Error('Caricamento su Drive fallito: ' + JSON.stringify(upData))

      return new Response(JSON.stringify({
        ok: true,
        drive_file_id: upData.id,
        drive_url: upData.webViewLink || `https://drive.google.com/file/d/${upData.id}/view`,
        file_name: safeName,
        in_attesa: inAttesa,
        cartella: inAttesa ? '00_INBOX / _protocollo' : undefined,
        dimensione: fileBytes.length,
      }), { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    /* (21/12/2026, chiesto dall'utente) CARICAMENTO A PEZZI per i file grandi.
       «upload» manda tutto il file in un colpo, in base64 dentro a JSON: sopra
       i 12 MB non reggeva, e il pacchetto del fascicolo di un convegno con 30
       attestati (circa 15 MB) restava fuori da Drive. Qui si apre una sessione
       «resumable» di Drive e il browser manda il file a pezzi di qualche MB,
       uno per chiamata: la memoria della funzione resta piccola qualunque sia
       il file. Nome e cartella seguono le stesse regole di «upload». */
    if (action === 'upload_inizia') {
      const { codice, filename, mime_type, parent_id } = body
      const totale = Number(body.totale)
      if (!filename) throw new Error('filename mancante')
      if (!Number.isInteger(totale) || totale <= 0) throw new Error('dimensione del file mancante')
      const folderId = parent_id || await zonaAttesa(token)
      const inAttesa = !parent_id
      const safeName = nomeSicuro(filename, codice)
      const r = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': mime_type || 'application/octet-stream',
            'X-Upload-Content-Length': String(totale),
          },
          body: JSON.stringify({ name: safeName, parents: [folderId] }),
        })
      const sessione = r.headers.get('Location') || ''
      if (!r.ok || !SESSIONE_RE.test(sessione)) {
        throw new Error('Drive non ha aperto il caricamento: ' + (await r.text()).slice(0, 300))
      }
      return new Response(JSON.stringify({
        ok: true, sessione, file_name: safeName, in_attesa: inAttesa,
        cartella: inAttesa ? '00_INBOX / _protocollo' : undefined,
      }), { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    if (action === 'upload_pezzo') {
      const sessione = String(body.sessione || '')
      const offset = Number(body.offset)
      const totale = Number(body.totale)
      if (!SESSIONE_RE.test(sessione)) throw new Error('sessione di caricamento non valida')
      if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(totale) || totale <= 0) throw new Error('posizione del pezzo non valida')
      if (!body.base64) throw new Error('pezzo vuoto')
      const pezzo = b64ToBytes(String(body.base64))
      const fine = offset + pezzo.length
      const ultimo = fine === totale
      if (fine > totale) throw new Error('il pezzo va oltre la fine del file')
      if (pezzo.length > PEZZO_MAX) throw new Error('pezzo troppo grande')
      if (!ultimo && pezzo.length % PEZZO_MIN !== 0) throw new Error('un pezzo intermedio deve essere multiplo di 256 KiB')
      const r = await fetch(sessione, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes ${offset}-${fine - 1}/${totale}` },
        body: pezzo,
      })
      if (r.status === 308) {
        /* Drive dice fin dove è arrivato: «Range: bytes=0-N» (assente = niente) */
        const range = r.headers.get('Range') || ''
        const m = range.match(/bytes=0-(\d+)/)
        const ricevuti = m ? Number(m[1]) + 1 : 0
        await r.body?.cancel()
        return new Response(JSON.stringify({ ok: true, finito: false, ricevuti }),
          { headers: { 'Content-Type': 'application/json', ...CORS } })
      }
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d.id) throw new Error('Caricamento su Drive fallito: ' + JSON.stringify(d).slice(0, 300))
      return new Response(JSON.stringify({
        ok: true, finito: true,
        drive_file_id: d.id,
        drive_url: d.webViewLink || `https://drive.google.com/file/d/${d.id}/view`,
        dimensione: totale,
      }), { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    /* Sfogliare le cartelle del vault, per scegliere un documento
       senza dover andare a cercarne il link su Drive a mano.
       Senza parent_id parte dalla radice; con `cerca` cerca per nome
       dappertutto, che su un archivio grande e' spesso piu' rapido. */
    if (action === 'sfoglia') {
      const { parent_id, cerca } = body
      const q = cerca
        ? `name contains '${esc(String(cerca))}' and trashed = false`
        : `'${parent_id || 'root'}' in parents and trashed = false`
      const u = 'https://www.googleapis.com/drive/v3/files?' + new URLSearchParams({
        q, pageSize: '200', orderBy: 'folder,name',
        fields: 'files(id,name,mimeType,size,modifiedTime)',
      })
      const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
      const d = await r.json()
      if (d.error) throw new Error('Non riesco a leggere la cartella: ' + JSON.stringify(d.error))
      /* Le note del vault (.md, .base, .canvas) non sono documenti da
         allegare: nel selettore non compaiono, come negli agganci
         (regola dell'utente, 16/09/2026). Le cartelle restano tutte. */
      const voci = (d.files || [])
        .filter((f: Record<string, string>) =>
          f.mimeType === 'application/vnd.google-apps.folder' || !/\.(md|base|canvas)$/i.test(f.name))
        .map((f: Record<string, string>) => ({
        id: f.id,
        nome: f.name,
        cartella: f.mimeType === 'application/vnd.google-apps.folder',
        mime: f.mimeType,
        dimensione: f.size ? Number(f.size) : null,
        modificato: f.modifiedTime,
      }))
      return new Response(JSON.stringify({ ok: true, voci }),
        { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    /* Da un percorso del vault ('2_AREE/Enti/FORMEDIL Italia') all'id
       della cartella, scendendo un segmento alla volta. Serve perche' il
       protocollo sa gia' dove il documento e' stato archiviato: quando si
       collega un file, tanto vale partire di li' invece che dalla radice.
       Restituisce anche la pila dei nomi, per le briciole di pane.       */
    if (action === 'cartella') {
      const percorsoTesto = String(body.percorso || '').trim()
      if (!percorsoTesto) throw new Error('percorso mancante')
      const segmenti = percorsoTesto.split(/[\\/]+/).map((x: string) => x.trim()).filter(Boolean)
      const pila: { id: string; nome: string }[] = []
      let padre: string | null = null
      let mancante: string | null = null
      for (const seg of segmenti) {
        /* Il primo segmento si cerca dentro la radice; se li' non c'e',
           lo si cerca dappertutto (e' quel che fa gia' zonaAttesa per
           00_INBOX, che nella radice condivisa non sempre si vede). */
        let id = await findFolder(token, seg, padre ?? 'root')
        if (!id && !padre) id = await findFolder(token, seg, null)
        if (!id) { mancante = seg; break }
        pila.push({ id, nome: seg })
        padre = id
      }
      return new Response(JSON.stringify({
        ok: true,
        id: pila.at(-1)?.id ?? null,
        pila,
        /* Se un pezzo del percorso non esiste su Drive si dice quale, e chi
           chiama apre la cartella piu' profonda che ha trovato invece di
           fallire: meglio partire vicini che ripartire dalla radice. */
        mancante,
      }), { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    /* Crea (o ritrova) una sottocartella. IDEMPOTENTE: se c'e' gia' la
       restituisce, non ne fa nascere una seconda con lo stesso nome —
       le cartelle di deposito (ES_2026-2027, 2026-09, NN_IMPRESA) le
       chiede lo stesso flusso a ogni giro. */
    if (action === 'crea_cartella') {
      const nome = pulito(String(body.nome || ''))
      const parent = String(body.parent_id || '').trim()
      if (!nome) throw new Error('nome della cartella mancante')
      if (!parent) throw new Error('parent_id mancante')
      let id = await findFolder(token, nome, parent)
      const creata = !id
      if (!id) id = await createFolder(token, nome, parent)
      return new Response(JSON.stringify({ ok: true, id, nome, creata }),
        { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    /* I documenti che portano gia' il codice del protocollo nel NOME.
       E' la regola dell'ufficio ribaltata a favore della macchina: il
       numero si scrive nel nome del file perche' l'umano lo ritrovi
       sfogliando Drive, e allora puo' ritrovarlo anche l'app — senza
       che nessuno vada a ripescare i link a mano.                      */
    if (action === 'agganci') {
      const codice = String(body.codice || '').trim()
      if (!codice) throw new Error('codice mancante')
      const u = 'https://www.googleapis.com/drive/v3/files?' + new URLSearchParams({
        q: `name contains '${esc(codice)}' and trashed = false`,
        pageSize: '100', fields: 'files(id,name,mimeType,size,modifiedTime)',
      })
      const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
      const d = await r.json()
      if (d.error) throw new Error('Ricerca su Drive fallita: ' + JSON.stringify(d.error))

      /* `name contains` e' una sottostringa qualunque, e la sola
         delimitazione non basta: '2012-in' pesca anche
         «ELEN_visite-cantiere-per-tecnico-2012-in-poi.xlsx», dove
         quel numero non e' un protocollo ma un anno (successo alla
         prima prova, 29/08/2026). Perche' sia un protocollo il codice
         deve essere annunciato come tale: preceduto da «Prot», oppure
         in testa al nome — la forma con cui l'app battezzava i file che
         caricava fino al 09/10/2026 (ora li battezza `…_Prot_<codice>`,
         in coda): i file di prima restano riconoscibili. */
      const codiceEsc = codice.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const fine = '([^0-9A-Za-z]|$)'
      const dentro = /^prot/i.test(codice)
        /* la serie unica dal 1/10/2026 ha gia' «Prot_» dentro al codice */
        ? new RegExp('(^|[^0-9A-Za-z])' + codiceEsc + fine, 'i')
        : new RegExp('(^' + codiceEsc + fine + ')'
          + '|((^|[^0-9A-Za-z])prot[._ -]*' + codiceEsc + fine + ')', 'i')

      const trovati = []
      for (const f of (d.files || [])) {
        if (f.mimeType === 'application/vnd.google-apps.folder') continue
        /* Le note del vault (companion .md, viste .base e .canvas) portano
           lo stesso protocollo nel nome del documento che descrivono, ma
           non sono documenti protocollati: non si agganciano mai, né in
           entrata né in uscita (regola dell'utente, 14/09/2026 — il piano
           2569-out era finito con la sua nota come documento principale). */
        if (/\.(md|base|canvas)$/i.test(f.name)) continue
        if (!dentro.test(f.name)) continue
        let cartella = ''
        try { cartella = (await percorso(token, f.id)).cartella } catch { /* si mostra lo stesso */ }
        trovati.push({
          id: f.id, nome: f.name, mime: f.mimeType, cartella,
          dimensione: f.size ? Number(f.size) : null,
          modificato: f.modifiedTime,
          drive_url: `https://drive.google.com/file/d/${f.id}/view`,
        })
      }
      trovati.sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
      return new Response(JSON.stringify({ ok: true, voci: trovati }),
        { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    if (action === 'dove') {
      const { drive_file_id } = body
      if (!drive_file_id) throw new Error('drive_file_id mancante')
      return new Response(JSON.stringify({ ok: true, ...(await percorso(token, drive_file_id)) }),
        { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    if (action === 'download') {
      const { drive_file_id } = body
      if (!drive_file_id) throw new Error('drive_file_id mancante')
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${drive_file_id}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!r.ok) throw new Error('Lettura da Drive fallita: ' + (await r.text()).slice(0, 300))
      const bytes = new Uint8Array(await r.arrayBuffer())
      return new Response(JSON.stringify({
        ok: true,
        base64: bytesToB64(bytes),
        mime_type: r.headers.get('Content-Type') || 'application/octet-stream',
      }), { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    if (action === 'delete') {
      const { drive_file_id } = body
      if (!drive_file_id) throw new Error('drive_file_id mancante')
      // Nel cestino, non cancellato per sempre: il vault non cancella (regola d'oro 4).
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${drive_file_id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      })
      if (!r.ok && r.status !== 404) throw new Error('Spostamento nel cestino fallito: ' + (await r.text()).slice(0, 300))
      return new Response(JSON.stringify({ ok: true, cestinato: true }), { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    /* (21/12/2026, chiesto dall'utente) Il nome a convenzione col codice del
       protocollo, dato a una scansione che sta gia' nella cartella della
       pratica: lo usa «Prepara gli allegati» della trasmissione a FORMEDIL
       Italia. Si cambia SOLO il nome: il file resta dov'e', l'id non cambia
       e il contenuto non si tocca. Se nella stessa cartella c'e' gia' un
       altro file con quel nome (a maiuscole ignorate, perche' il disco del
       vault non le distingue) ci si ferma: Drive accetterebbe due nomi
       uguali, il PC no, e la sincronizzazione ne perderebbe uno. */
    if (action === 'rinomina') {
      const id = String(body.drive_file_id || '').trim()
      const nome = String(body.nome || '').trim()
      if (!id) throw new Error('drive_file_id mancante')
      if (!nome || nome !== pulito(nome) || nome.length > 200) throw new Error('nome non valido: ' + nome)
      const rf = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,parents,trashed`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const f = await rf.json()
      if (f.error || !f.id || f.trashed) throw new Error('File non trovato su Drive: ' + id)
      if (f.name === nome) {
        return new Response(JSON.stringify({ ok: true, id, nome, gia: true }),
          { headers: { 'Content-Type': 'application/json', ...CORS } })
      }
      for (const padre of (f.parents || [])) {
        const u = 'https://www.googleapis.com/drive/v3/files?' + new URLSearchParams({
          q: `'${padre}' in parents and trashed = false`, pageSize: '1000', fields: 'files(id,name)',
        })
        const rl = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
        const dl = await rl.json()
        if (dl.error) throw new Error('Non riesco a leggere la cartella: ' + JSON.stringify(dl.error))
        const doppio = (dl.files || []).find((x: Record<string, string>) =>
          x.id !== id && x.name.toLowerCase() === nome.toLowerCase())
        if (doppio) throw new Error(`Nella cartella c'e' gia' un altro file chiamato «${doppio.name}»: non rinomino.`)
      }
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nome }),
      })
      const d = await r.json()
      if (!r.ok || d.name !== nome) throw new Error('Rinomina fallita: ' + JSON.stringify(d).slice(0, 300))
      return new Response(JSON.stringify({ ok: true, id, nome, prima: f.name }),
        { headers: { 'Content-Type': 'application/json', ...CORS } })
    }

    throw new Error('azione non riconosciuta: ' + action)
  } catch (e) {
    console.error('allegati-protocollo:', e)
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 400, headers: { 'Content-Type': 'application/json', ...CORS },
    })
  }
})
