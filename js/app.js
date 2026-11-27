/* ============================================================
   Avvio dell'applicazione: accesso, controllo del ruolo,
   navigazione tra i moduli.
   Il client Supabase e le funzioni condivise stanno in core.js:
   questo file ha un await di primo livello e nessun altro modulo
   deve dipendere da lui, altrimenti l'import resta appeso.
   ============================================================ */

import { sb, state, $, $$, esc, toast, attendi, mostraVista, chiudiDrawer, leggiData } from './core.js';
import './ordina.js';   // ordinamento per colonna di tutte le tabelle .tbl (solo effetto collaterale)
import './spunta-tutti.js';   // la casella «spunta tutte le righe» in testa alle tabelle con le spunte

/* ── accesso ──────────────────────────────────────────────── */
async function accedi() {
  const email = $('#login-email').value.trim();
  const pwd = $('#login-pwd').value;
  const msg = $('#login-msg');
  msg.className = 'login-msg';
  msg.textContent = '';

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    msg.className = 'login-msg err';
    msg.textContent = 'Indirizzo email non valido.';
    return;
  }
  if (!pwd) {
    msg.className = 'login-msg err';
    msg.textContent = 'Inserisci la password, oppure chiedi il link di accesso via email.';
    return;
  }

  const btn = $('#login-btn');
  attendi(btn, true, 'Accesso in corso…');
  const { error } = await sb.auth.signInWithPassword({ email, password: pwd });
  attendi(btn, false);

  if (error) {
    msg.className = 'login-msg err';
    msg.textContent = /invalid login|invalid credentials/i.test(error.message)
      ? 'Email o password non corretti.'
      : error.message;
    return;
  }

  /* l'avvio dell'app sta in un await di primo livello, ormai concluso:
     si ricarica, cosi' la sessione appena creata viene letta da capo. */
  location.reload();
}

/* Il link via posta resta per chi non ha ancora una password.
   La password invece non passa dall'SMTP, quindi regge anche
   quando l'invio delle mail e' fermo. */

async function inviaLink() {
  const email = $('#login-email').value.trim();
  const msg = $('#login-msg');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    msg.className = 'login-msg err';
    msg.textContent = 'Indirizzo email non valido.';
    return;
  }
  const btn = $('#login-link');
  attendi(btn, true, 'Invio in corso…');
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.href.split('#')[0] },
  });
  attendi(btn, false);
  if (error) {
    msg.className = 'login-msg err';
    msg.textContent = error.message.includes('rate')
      ? 'Troppe richieste ravvicinate: attendi qualche minuto e riprova.'
      : error.message;
  } else {
    msg.className = 'login-msg ok';
    msg.textContent = 'Ti abbiamo inviato il link di accesso: controlla la posta.';
  }
}

function mostraLogin(messaggio = '') {
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
  if (messaggio) {
    $('#login-msg').className = 'login-msg err';
    $('#login-msg').textContent = messaggio;
  }
}

/* ── smistamento verso i moduli ───────────────────────────────
   Le librerie pesanti (PDF) si caricano solo quando servono. */
const mod = {};

async function vaiA(vista) {
  if (vista === 'nuovo-in') return mod.protocollo?.apriForm('IN');
  if (vista === 'nuovo-out') return mod.protocollo?.apriForm('OUT');

  if (vista === 'imprese') {
    mostraVista('imprese');
    $('#imprese-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.imprese = mod.imprese || await import('./imprese.js');
    return mod.imprese.render();
  }

  if (vista === 'zone-tecnici') {
    mostraVista('zone-tecnici');
    $('#zone-tecnici-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod['zone-tecnici'] = mod['zone-tecnici'] || await import('./zone-tecnici.js');
    return mod['zone-tecnici'].render();
  }

  if (vista === 'doc-tecnici') {
    mostraVista('doc-tecnici');
    $('#doc-tecnici-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.docTecnici = mod.docTecnici || await import('./documenti-tecnici.js');
    return mod.docTecnici.render();
  }

  if (vista === 'rlst') {
    mostraVista('rlst');
    $('#rlst-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.rlst = mod.rlst || await import('./rlst.js');
    return mod.rlst.render();
  }

  if (vista === 'rls') {
    mostraVista('rls');
    $('#rls-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.rls = mod.rls || await import('./rls.js');
    return mod.rls.render();
  }

  if (vista === 'segnalazioni') {
    mostraVista('segnalazioni');
    $('#segnalazioni-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.segnalazioni = mod.segnalazioni || await import('./segnalazioni.js');
    return mod.segnalazioni.render();
  }

  if (vista === 'consulenze') {
    mostraVista('consulenze');
    $('#consulenze-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.consulenze = mod.consulenze || await import('./consulenze.js');
    return mod.consulenze.render();
  }

  if (vista === 'visite') {
    mostraVista('visite');
    $('#visite-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.visite = mod.visite || await import('./visite.js');
    return mod.visite.render();
  }

  if (vista === 'stage') {
    mostraVista('stage');
    $('#stage-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.stage = mod.stage || await import('./stage.js');
    return mod.stage.render();
  }

  if (vista === 'notifiche') {
    mostraVista('notifiche');
    $('#notifiche-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.notifiche = mod.notifiche || await import('./notifiche.js');
    return mod.notifiche.render();
  }

  if (vista === 'conferenze') {
    mostraVista('conferenze');
    $('#conferenze-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.conferenze = mod.conferenze || await import('./conferenze.js');
    return mod.conferenze.render();
  }

  if (vista === 'attestazioni') {
    mostraVista('attestazioni');
    $('#attestazioni-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.attestazioni = mod.attestazioni || await import('./attestazioni.js');
    return mod.attestazioni.render();
  }

  if (vista === 'questionari') {
    mostraVista('questionari');
    $('#questionari-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.questionari = mod.questionari || await import('./questionari.js');
    return mod.questionari.render();
  }

  if (vista === 'home') {
    mostraVista('home');
    $('#home-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.home = mod.home || await import('./home.js');
    return mod.home.render();
  }

  if (vista === 'corsi') {
    mostraVista('corsi');
    $('#corsi-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.corsi = mod.corsi || await import('./corsi.js');
    return mod.corsi.render();
  }

  if (vista === 'persone') {
    mostraVista('persone');
    $('#persone-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.persona = mod.persona || await import('./persona.js');
    return mod.persona.render();
  }

  if (vista === 'presenze') {
    mostraVista('presenze');
    $('#presenze-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.presenze = mod.presenze || await import('./presenze.js');
    return mod.presenze.render();
  }

  if (vista === 'fatture-tecnici') {
    mostraVista('fatture-tecnici');
    $('#fatture-tecnici-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod['fatture-tecnici'] = mod['fatture-tecnici'] || await import('./fatture-tecnici.js');
    return mod['fatture-tecnici'].render();
  }

  if (vista === 'amministrazione') {
    mostraVista('amministrazione');
    $('#amministrazione-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.amministrazione = mod.amministrazione || await import('./amministrazione.js');
    return mod.amministrazione.render();
  }

  if (vista === 'comunicazione') {
    mostraVista('comunicazione');
    /* due linguette (27/11/2026): i post social e il benvenuto alle imprese nuove iscritte */
    mod.benvenuto = mod.benvenuto || await import('./benvenuto.js');
    return mod.benvenuto.apriSezione();
  }
  if (vista === 'commissione') {
    mostraVista('commissione');
    mod.commissione = mod.commissione || await import('./commissione.js');
    return mod.commissione.render();
  }
  if (vista === 'nomine') {
    mostraVista('nomine');
    $('#nomine-host').innerHTML = '<p class="empty">Un istante…</p>';
    mod.nomine = mod.nomine || await import('./nomine.js');
    return mod.nomine.render();
  }

  if (vista === 'statistiche') {
    mostraVista('statistiche');
    mod.statistiche = mod.statistiche || await import('./statistiche.js');
    return mod.statistiche.render();
  }

  mostraVista('registro');
  mod.protocollo?.ricarica();
}

/* ── eventi di base ───────────────────────────────────────── */
$('#login-btn').addEventListener('click', accedi);
$('#login-link').addEventListener('click', inviaLink);
$('#login-email').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#login-pwd').focus(); });
$('#login-pwd').addEventListener('keydown', (e) => { if (e.key === 'Enter') accedi(); });
/* «Mostra la password» anche all'accesso (28/09/2026) */
$('#login-mostra').addEventListener('change', (e) => { $('#login-pwd').type = e.target.checked ? 'text' : 'password'; });
$('#logout-btn').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
$('#menu-toggle').addEventListener('click', () => $('#sidebar').classList.toggle('is-open'));
$('#drawer-close').addEventListener('click', chiudiDrawer);
/* La scheda si chiude con la ✕ o con Esc, NON con un clic sullo sfondo
   (18/09/2026, chiesto dall'utente): un clic finito per caso fuori dal
   pannello lo faceva sparire con tutto quello che si stava scrivendo.
   Esc resta, ma con due prudenze: se sopra c'e' una finestra (mail,
   timbro, selettore) Esc e' suo e la scheda sotto non si tocca; e se si
   sta scrivendo in un campo, il primo Esc esce dal campo e basta. */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || $('#drawer').classList.contains('hidden')) return;
  if (document.querySelector('.drawer-bg:not(#drawer-bg)')) return;
  const el = document.activeElement;
  if (el && el !== document.body && el.matches('input, textarea, select, [contenteditable="true"]')) {
    el.blur();
    return;
  }
  chiudiDrawer();
});

/* Incollare una data in un campo «date» (08/09/2026, chiesto dall'utente).
   Il browser ignora l'incolla su input[type=date]: qui si intercetta,
   si legge «12/03/2021» (o 12-03-2021, 2021-03-12, 12032021) e si
   scrive il valore nel campo, come se fosse stato digitato. Vale per
   tutti i 33 campi data dell'app senza toccarli uno per uno. */
document.addEventListener('paste', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.type !== 'date') return;
  const testo = (e.clipboardData || window.clipboardData)?.getData('text') || '';
  const iso = leggiData(testo);
  if (!iso) return;
  e.preventDefault();
  el.value = iso;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
});

$$('.nav-item').forEach((b) => b.addEventListener('click', () => vaiA(b.dataset.view)));
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-goto]');
  if (g) vaiA(g.dataset.goto);
});

/* dal cruscotto: apri una pratica nella sua vista */
document.addEventListener('apri-pratica', async (e) => {
  const { vista, id } = e.detail || {};
  if (!vista) return;
  await vaiA(vista);
  if (vista === 'corsi') return mod.corsi?.apriCorso?.(id);
  return mod[vista]?.apriPratica?.(id);
});

/* ── avvio ────────────────────────────────────────────────── */
try {
  const { data: { session } } = await sb.auth.getSession();

  if (!session) {
    mostraLogin();
  } else {
    state.user = session.user;
    state.email = session.user.email || '';
    /* (17/11/2026) le letture e i moduli dell'avvio partono INSIEME, subito: prima erano in fila
       (ruolo, modulo del cambio password, cambio password, tipi di documento), e sul telefono ogni
       attesa si sommava all'altra. Ognuna si usa più sotto, nel punto di prima. */
    const subito = (q) => q.then((r) => r, (e) => ({ data: null, error: e }));
    const pSegreteria = subito(sb.rpc('is_segreteria'));
    const pPassword = subito(sb.rpc('deve_cambiare_password'));
    const pTipi = subito(sb.from('s_tipo_doc').select('*').order('descrizione'));
    const pCambio = import('./cambio-password.js');
    pCambio.catch(() => {});

    /* l'app è riservata alla segreteria; il Direttore ha un ingresso
       suo, limitato alle autorizzazioni (pagina Segnalazioni), e
       l'Amministrazione il suo, limitato ai mandati di pagamento
       (16/09/2026) */
    const { data: abilitato, error: errRuolo } = await pSegreteria;
    /* per la segreteria i moduli della prima pagina si scaricano intanto (lo stesso import, poi, li ritrova) */
    if (abilitato && !errRuolo) for (const m of ['./protocollo.js', './home.js']) import(m).catch(() => {});
    let soloDirettore = false;
    let soloAmministrazione = false;
    if (errRuolo || !abilitato) {
      const [{ data: dir }, { data: amm }] = await Promise.all([sb.rpc('is_direttore'), sb.rpc('is_amministrazione')]);
      soloDirettore = !!dir;
      soloAmministrazione = !dir && !!amm;
    }
    if ((errRuolo || !abilitato) && !soloDirettore && !soloAmministrazione) {
      await sb.auth.signOut();
      mostraLogin(`L'indirizzo ${state.email} non è abilitato all'app Segreteria. Chiedi l'abilitazione al coordinatore.`);
    } else if (!(await (await pCambio).obbligaCambioPassword(pPassword))) {
      /* cambio password obbligatorio non fatto (27/09/2026): l'app resta chiusa */
    } else {
      state.soloDirettore = soloDirettore;
      state.soloAmministrazione = soloAmministrazione;
      $('#login').classList.add('hidden');
      $('#app').classList.remove('hidden');
      $('#user-email').textContent = state.email;
      /* manuali d'uso: pulsante in fondo al menu, anche per il Direttore */
      import('./manuali.js').then((m) => m.collegaManuali()).catch((e) => console.warn('[manuali]', e));
      /* chi non legge la casella d'ufficio: l'elenco dei secondi indirizzi, per le bozze (28/09/2026) */
      import('./secondi-indirizzi.js').then((m) => m.carica(sb)).catch((e) => console.warn('[secondi indirizzi]', e));

      const { data: tipi } = await pTipi;
      state.tipiDoc = tipi || [];

      /* link profondo dalle mail: #segnalazione-<id>, #consulenza-<id>,
         #visita-<id> o #conferenza-<id> apre la pratica; #notifica-<id>
         arriva dalla mail interna della strada diretta del portale (12/09/2026) */
      const hashPratica = location.hash.match(/^#(segnalazione|notifica|consulenza|visita|conferenza|attestazione|ferie|fattura|mandato|critico)-(\d+)$/);
      /* #vista-<nome> apre una vista senza pratica: e' il link della mail
         interna del portale servizi, che parte PRIMA dell'import delle 6:30
         e quindi non ha ancora un id di pratica da puntare (06/09/2026) */
      const hashVista = location.hash.match(/^#vista-([a-z-]+)$/);
      /* #impresa-<chiave> apre la scheda dell'impresa: è il doppio clic
         sulle righe impresa del gestionale visite (04/10/2026) */
      const hashImpresa = location.hash.match(/^#impresa-(.+)$/);
      const apriDaHash = async () => {
        if (hashVista) { await vaiA(hashVista[1]); return; }
        if (!hashPratica) return;
        /* i cantieri critici non hanno una vista propria: vivono nel cruscotto.
           #critico-<id> apre il caso alla segreteria e la maschera della proposta
           al Direttore (17/09/2026) */
        if (hashPratica[1] === 'critico') {
          await vaiA(soloDirettore ? 'segnalazioni' : 'home');
          await (await import('./cantieri-critici.js')).apriDaLink(Number(hashPratica[2]));
          return;
        }
        const vista = { segnalazione: 'segnalazioni', notifica: 'notifiche', consulenza:'consulenze', visita: 'visite', conferenza: 'conferenze', attestazione: 'attestazioni', ferie: 'presenze', fattura: 'fatture-tecnici', mandato: 'amministrazione' }[hashPratica[1]];
        await vaiA(vista);
        await mod[vista]?.apriPratica?.(Number(hashPratica[2]));
      };

      if (soloAmministrazione) {
        /* l'Amministrazione vede solo i mandati di pagamento: il resto è
           chiuso dalle policy (non è «personale»), qui si toglie dal menu */
        $('#topbar-sub').textContent = 'Mandati di pagamento — Amministrazione';
        $$('.nav-item').forEach((b) => { if (b.dataset.view !== 'amministrazione') b.style.display = 'none'; });
        $$('.nav-sep').forEach((s) => { s.style.display = 'none'; });
        if (hashPratica?.[1] === 'mandato') await apriDaHash();
        else if (hashPratica?.[1] === 'ferie') {
          /* la bozza «richiesta approvata» porta #ferie-<id> (19/10/2026): all'Amministrazione
             si apre nella sua pagina, in sola lettura, con la presa visione */
          await vaiA('amministrazione');
          await (await import('./amministrazione.js')).dettaglioFerie(Number(hashPratica[2]));
        } else await vaiA('amministrazione');
      } else if (soloDirettore) {
        /* il Direttore vede solo le pratiche da autorizzare: le altre
           viste sono comunque chiuse dalle policy del database */
        $('#topbar-sub').textContent = 'Autorizzazioni — Direzione';
        $$('.nav-item').forEach((b) => {
          if (!['segnalazioni', 'consulenze', 'visite', 'conferenze', 'attestazioni', 'presenze'].includes(b.dataset.view)) b.style.display = 'none';
        });
        if (hashPratica || hashVista) await apriDaHash();
        else {
          await vaiA('segnalazioni');
          /* se c'è una proposta che aspetta lui sui cantieri critici, gliela si mostra subito */
          try { await (await import('./cantieri-critici.js')).elencoDirettore(); } catch (e) { console.warn('[critici]', e); }
        }
      } else {
        mod.protocollo = await import('./protocollo.js');
        /* (17/11/2026) l'elenco del registro si carica INTANTO che si apre il cruscotto: prima si
           aspettava il registro, che all'apertura non si vede. Filtri ed eventi init li prepara
           subito, prima della sua prima attesa. Un errore resta scritto nel registro. */
        const pInit = mod.protocollo.init();
        /* la prima pagina è il CRUSCOTTO, non il registro (deciso 01/09/2026) */
        if (hashImpresa) {
          await pInit;
          mod.imprese = mod.imprese || await import('./imprese.js');
          await mod.imprese.apriScheda(decodeURIComponent(hashImpresa[1]));
        } else if (hashPratica || hashVista) { await pInit; await apriDaHash(); }
        else {
          pInit.catch((e) => {
            console.error('[avvio] registro', e);
            const tb = $('#tb-registro');
            if (tb) tb.innerHTML = `<tr><td colspan="8" class="empty">Registro non caricato: ${esc(e.message)}</td></tr>`;
          });
          await vaiA('home');
        }
      }
    }
  }
} catch (e) {
  console.error('[avvio]', e);
  const tb = $('#tb-registro');
  if (tb) tb.innerHTML = `<tr><td colspan="8" class="empty">Avvio non riuscito: ${esc(e.message)}</td></tr>`;
  toast('Avvio non riuscito: ' + e.message, 'err');
}
