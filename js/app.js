import { encryptEnvelope, decryptEnvelope } from './crypto.js';
import { runSecretDraw } from './draw.js';
import {
  formatFrenchDate,
  getParticipantCompanionMessage,
  buildOrganizerReminders,
  exportParticipantRemindersIcs,
  exportOrganizerRemindersIcs,
  buildGoogleCalendarUrl
} from './reminders.js';

const STORAGE_KEY = 'secretsanta_doux_v1';
const NOTE_PREFIX = 'secretsanta_note_';
const DEFAULT_COUNT = 10;

const DEMO_PARTICIPANTS = [
  { name: 'Camille', hint: 'Thé vert japonais, carnets à points, bougies boisées' },
  { name: 'Lucas', hint: 'Café en grains, romans policiers, chocolat noir' },
  { name: 'Inès', hint: 'Plantes grasses, aquarelle, tisanes aux épices' },
  { name: 'Théo', hint: 'Jeux de société rapides, cuisine italienne, chaussettes rigolotes' },
  { name: 'Manon', hint: 'Romans graphiques, miel artisanal, papeterie' },
  { name: 'Raphaël', hint: 'Vinyles ou playlists, randonnée, gourmandises salées' },
  { name: 'Chloé', hint: 'Pâtisserie, tasses en céramique, fleurs séchées' },
  { name: 'Noah', hint: 'Photographie argentique, science-fiction, épices du monde' },
  { name: 'Léa', hint: 'Yoga & cocooning, baumes naturels, romans feel-good' },
  { name: 'Gabriel', hint: 'Bières artisanales locales, puzzles, BD d’humour' }
];

const PLACEHOLDER_NAMES = [
  'Camille', 'Lucas', 'Inès', 'Théo', 'Manon',
  'Raphaël', 'Chloé', 'Noah', 'Léa', 'Gabriel'
];

/* ==========================================================================
   State Management
   ========================================================================== */

function getDefaultEventDate() {
  const now = new Date();
  const year = now.getFullYear();
  // If we're in Nov or early Dec, default to Dec 24 of current year
  if (now.getMonth() === 10 || (now.getMonth() === 11 && now.getDate() <= 21)) {
    return `${year}-12-24`;
  }
  const future = new Date(now.getTime() + 14 * 86400000);
  const y = future.getFullYear();
  const m = String(future.getMonth() + 1).padStart(2, '0');
  const d = String(future.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyParticipants(count = DEFAULT_COUNT) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    hint: '',
    exclusions: []
  }));
}

const state = {
  step: 1, // 1: setup, 2: share envelopes, 3: kind reminders
  event: {
    title: 'Secret Santa de Noël',
    date: getDefaultEventDate(),
    budget: '20 €',
    note: 'Zéro pression : l’essentiel, c’est la petite attention qui fait sourire !'
  },
  participants: createEmptyParticipants(DEFAULT_COUNT),
  openExclusionId: null,
  // Encrypted envelopes only (organizer never sees plaintext receiver!)
  envelopes: [], // [{ giverId, giverName, token, sent: boolean }]
  reminderTone: 'warm', // 'warm' | 'playful' | 'short'
  sentReminders: {}, // { milestoneId: true }
  saveLocally: true,
  errorMessage: '',
  // Participant reveal mode state
  reveal: {
    active: false,
    token: '',
    data: null,
    opened: false,
    error: ''
  }
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function persistState() {
  try {
    if (!state.saveLocally) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    const snapshot = {
      step: state.step,
      event: state.event,
      participants: state.participants,
      envelopes: state.envelopes,
      reminderTone: state.reminderTone,
      sentReminders: state.sentReminders,
      savedAt: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved && Array.isArray(saved.participants) && saved.participants.length >= 3) {
      state.event = { ...state.event, ...(saved.event || {}) };
      state.participants = saved.participants;
      state.envelopes = Array.isArray(saved.envelopes) ? saved.envelopes : [];
      state.reminderTone = saved.reminderTone || 'warm';
      state.sentReminders = saved.sentReminders || {};
      state.step = saved.envelopes && saved.envelopes.length > 0 ? saved.step || 2 : 1;
    }
  } catch {
    // Corrupted storage — ignore safely
  }
}

function getBaseUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

function buildEnvelopeUrl(token) {
  return `${getBaseUrl()}#s=${token}`;
}

/* ==========================================================================
   Toast & Celebrations
   ========================================================================== */

let toastTimer = null;
function showToast(message) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  region.innerHTML = `<div class="toast" role="status">${escapeHtml(message)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    region.innerHTML = '';
  }, 2900);
}

function triggerPaperConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#b5332a', '#1f4e3d', '#c48b3b', '#d98c5f', '#4e7d69'];
  const cx = window.innerWidth / 2;
  const cy = Math.min(window.innerHeight * 0.38, 320);

  for (let i = 0; i < 34; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-piece';
    const angle = (Math.PI * 2 * i) / 34 + (Math.random() - 0.5) * 0.35;
    const dist = 90 + Math.random() * 200;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist + 90;
    el.style.left = `${cx}px`;
    el.style.top = `${cy}px`;
    el.style.background = colors[i % colors.length];
    el.style.setProperty('--dx', `${dx.toFixed(0)}px`);
    el.style.setProperty('--dy', `${dy.toFixed(0)}px`);
    el.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 540)}deg`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1450);
  }
}

async function copyText(text, successMsg = 'Copié dans le presse-papiers !') {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast(successMsg);
    return true;
  } catch {
    showToast('Copie impossible automatiquement — sélectionnez le texte manuellement.');
    return false;
  }
}

/* ==========================================================================
   Rendering — Top-Level Router
   ========================================================================== */

function renderApp() {
  const orgRoot = document.getElementById('organizer-view');
  const revealRoot = document.getElementById('reveal-view');

  if (state.reveal.active) {
    orgRoot.classList.add('is-hidden');
    revealRoot.classList.remove('is-hidden');
    renderRevealView();
  } else {
    revealRoot.classList.add('is-hidden');
    orgRoot.classList.remove('is-hidden');
    renderOrganizerView();
  }
  updateRgpdStorageStatus();
}

/* ==========================================================================
   Rendering — Organizer Flow
   ========================================================================== */

function renderOrganizerView() {
  updateStepperUI();

  const step1El = document.getElementById('step-1-panel');
  const step2El = document.getElementById('step-2-panel');
  const step3El = document.getElementById('step-3-panel');

  step1El.classList.toggle('is-hidden', state.step !== 1);
  step2El.classList.toggle('is-hidden', state.step !== 2);
  step3El.classList.toggle('is-hidden', state.step !== 3);

  if (state.step === 1) renderStep1();
  if (state.step === 2) renderStep2();
  if (state.step === 3) renderStep3();
}

function updateStepperUI() {
  const hasDraw = state.envelopes.length > 0;
  const buttons = document.querySelectorAll('.step-btn');
  buttons.forEach((btn) => {
    const num = Number(btn.dataset.step);
    btn.classList.toggle('is-active', state.step === num);
    btn.classList.toggle('is-done', num === 1 && hasDraw);
    btn.disabled = num === 2 && !hasDraw;
    btn.setAttribute('aria-current', state.step === num ? 'step' : 'false');
  });
}

function renderStep1() {
  // Sync top event inputs without losing focus if already active
  const titleInput = document.getElementById('event-title');
  const dateInput = document.getElementById('event-date');
  const budgetInput = document.getElementById('event-budget');
  const noteInput = document.getElementById('event-note');
  const saveCheck = document.getElementById('save-locally-checkbox');

  if (document.activeElement !== titleInput) titleInput.value = state.event.title;
  if (document.activeElement !== dateInput) dateInput.value = state.event.date;
  if (document.activeElement !== budgetInput) budgetInput.value = state.event.budget;
  if (document.activeElement !== noteInput) noteInput.value = state.event.note;
  saveCheck.checked = state.saveLocally;

  // Filled count badge
  const filledCount = state.participants.filter((p) => p.name.trim().length > 0).length;
  const totalSlots = state.participants.length;
  const badge = document.getElementById('participant-count-badge');
  badge.textContent = `${filledCount} / ${totalSlots} prénoms renseignés`;
  badge.classList.toggle('is-incomplete', filledCount < 3);

  // Error banner
  const errorBox = document.getElementById('step1-error');
  if (state.errorMessage) {
    errorBox.classList.remove('is-hidden');
    errorBox.textContent = state.errorMessage;
  } else {
    errorBox.classList.add('is-hidden');
    errorBox.textContent = '';
  }

  // Render participant rows
  const listEl = document.getElementById('participant-list');
  const namedOthers = state.participants.filter((p) => p.name.trim().length > 0);

  listEl.innerHTML = state.participants
    .map((p, idx) => {
      const placeholderName = PLACEHOLDER_NAMES[idx] || `Participant ${idx + 1}`;
      const exclCount = p.exclusions.filter((exId) =>
        state.participants.some((other) => other.id === exId && other.id !== p.id)
      ).length;
      const isDrawerOpen = state.openExclusionId === p.id;

      let drawerHtml = '';
      if (isDrawerOpen) {
        const candidates = namedOthers.filter((other) => other.id !== p.id);
        drawerHtml = `
          <div class="exclusion-drawer">
            <div class="exclusion-drawer-title">
              ${escapeHtml(p.name.trim() || `Participant ${idx + 1}`)} ne doit pas tirer :
            </div>
            ${
              candidates.length === 0
                ? `<p class="field-hint">Renseignez d’abord d’autres prénoms pour définir des exclusions.</p>`
                : `<div class="exclusion-chips">
                    ${candidates
                      .map((other) => {
                        const isExcl = p.exclusions.includes(other.id);
                        return `
                          <button type="button"
                            class="excl-chip ${isExcl ? 'is-excluded' : ''}"
                            data-action="toggle-excl"
                            data-giver="${p.id}"
                            data-target="${other.id}"
                            aria-pressed="${isExcl}">
                            ${isExcl ? '✕ ' : '+ '}${escapeHtml(other.name.trim())}
                          </button>
                        `;
                      })
                      .join('')}
                  </div>`
            }
          </div>
        `;
      }

      return `
        <div class="participant-row" data-id="${p.id}">
          <span class="participant-index" aria-hidden="true">${idx + 1}</span>
          <input
            type="text"
            class="name-input"
            data-field="name"
            data-id="${p.id}"
            value="${escapeHtml(p.name)}"
            placeholder="Prénom ${idx + 1} (ex. ${placeholderName})"
            aria-label="Prénom du participant ${idx + 1}"
            maxlength="40"
          />
          <input
            type="text"
            class="hint-input"
            data-field="hint"
            data-id="${p.id}"
            value="${escapeHtml(p.hint)}"
            placeholder="Indice cadeau optionnel (thé, BD, plantes…)"
            aria-label="Indice cadeau du participant ${idx + 1}"
            maxlength="120"
          />
          <button
            type="button"
            class="excl-btn ${exclCount > 0 ? 'has-exclusions' : ''}"
            data-action="open-excl"
            data-id="${p.id}"
            aria-expanded="${isDrawerOpen}"
            title="Définir qui cette personne ne doit pas tirer">
            ${exclCount > 0 ? `Exclusions (${exclCount})` : 'Exclusions'}
          </button>
          <button
            type="button"
            class="remove-btn"
            data-action="remove-participant"
            data-id="${p.id}"
            ${state.participants.length <= 3 ? 'disabled' : ''}
            aria-label="Retirer le participant ${idx + 1}"
            title="Retirer cette ligne">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
          ${drawerHtml}
        </div>
      `;
    })
    .join('');
}

function renderStep2() {
  const total = state.envelopes.length;
  const sentCount = state.envelopes.filter((e) => e.sent).length;
  const pct = total > 0 ? Math.round((sentCount / total) * 100) : 0;

  document.getElementById('share-progress-title').textContent =
    sentCount === total && total > 0
      ? `Bravo ! Les ${total} enveloppes secrètes ont été partagées`
      : `${sentCount} sur ${total} enveloppes partagées`;
  document.getElementById('share-progress-sub').textContent =
    'Les noms tirés restent chiffrés dans chaque lien : même vous ne pouvez pas vous spoiler.';
  document.getElementById('share-progress-fill').style.width = `${pct}%`;

  const grid = document.getElementById('envelope-grid');
  grid.innerHTML = state.envelopes
    .map((env, idx) => {
      const initial = env.giverName.trim().charAt(0).toUpperCase() || String(idx + 1);
      return `
        <article class="envelope-card ${env.sent ? 'is-sent' : ''}">
          <div class="envelope-card-top">
            <div class="envelope-person">
              <span class="seal-dot" aria-hidden="true">${escapeHtml(initial)}</span>
              <div style="min-width:0">
                <div class="envelope-person-name">${escapeHtml(env.giverName)}</div>
                <div class="envelope-person-sub">Enveloppe secrète #${idx + 1}</div>
              </div>
            </div>
            <button
              type="button"
              class="sent-toggle ${env.sent ? 'is-sent' : ''}"
              data-action="toggle-sent"
              data-index="${idx}"
              aria-pressed="${env.sent}">
              ${env.sent ? '✓ Envoyée' : 'À envoyer'}
            </button>
          </div>
          <div class="envelope-actions">
            <button type="button" class="btn btn-pine btn-sm" data-action="copy-envelope" data-index="${idx}">
              Copier le lien
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="wa-envelope" data-index="${idx}">
              WhatsApp
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="mail-envelope" data-index="${idx}">
              E-mail
            </button>
            <a class="btn btn-ghost btn-sm" href="${escapeHtml(buildEnvelopeUrl(env.token))}" target="_blank" rel="noopener" title="Ouvrir cette enveloppe dans un nouvel onglet">
              Ouvrir
            </a>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderStep3() {
  // Update tone pills
  document.querySelectorAll('.tone-pill').forEach((pill) => {
    const active = pill.dataset.tone === state.reminderTone;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const milestones = buildOrganizerReminders(state.event, state.reminderTone);
  const timeline = document.getElementById('reminder-timeline');

  timeline.innerHTML = milestones
    .map((m) => {
      const isDone = Boolean(state.sentReminders[m.id]);
      return `
        <article class="reminder-card ${m.recommended ? 'is-recommended' : ''}">
          <div class="reminder-top">
            <div class="reminder-when">
              <span>${escapeHtml(m.whenLabel)}</span>
              <span class="reminder-date-pill">${escapeHtml(m.dateHint)}</span>
              ${m.recommended ? '<span class="reminder-date-pill" style="background:var(--surface-gold-tint);color:#7c5115;">Prochain conseillé</span>' : ''}
            </div>
            <button
              type="button"
              class="sent-toggle ${isDone ? 'is-sent' : ''}"
              data-action="toggle-reminder-done"
              data-milestone="${m.id}"
              aria-pressed="${isDone}">
              ${isDone ? '✓ Envoyé' : 'Marquer envoyé'}
            </button>
          </div>
          <h3>${escapeHtml(m.title)}</h3>
          <div class="reminder-preview">${escapeHtml(m.text)}</div>
          <div class="reminder-actions">
            <button type="button" class="btn btn-pine btn-sm" data-action="copy-reminder" data-milestone="${m.id}">
              Copier le message
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="wa-reminder" data-milestone="${m.id}">
              Partager sur WhatsApp
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="mail-reminder" data-milestone="${m.id}">
              Envoyer par e-mail
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

/* ==========================================================================
   Rendering — Participant Reveal Mode (#s=...)
   ========================================================================== */

function getParticipantNoteKey(token) {
  return `${NOTE_PREFIX}${token.slice(0, 14)}`;
}

function renderRevealView() {
  const root = document.getElementById('reveal-view');

  if (state.reveal.error) {
    root.innerHTML = `
      <div class="reveal-wrapper">
        <div class="sealed-card">
          <p class="sealed-eyebrow">Oups, lien invalide</p>
          <h1>Cette enveloppe ne peut pas être ouverte</h1>
          <p class="sealed-note">${escapeHtml(state.reveal.error)} Demandez à l’organisateur de vous renvoyer votre lien secret complet.</p>
          <button type="button" class="btn btn-pine" id="btn-back-organizer">
            Créer un nouveau Secret Santa
          </button>
        </div>
      </div>
    `;
    document.getElementById('btn-back-organizer').addEventListener('click', exitRevealMode);
    return;
  }

  const data = state.reveal.data;
  if (!data) return;

  if (!state.reveal.opened) {
    root.innerHTML = `
      <div class="reveal-wrapper">
        <div class="sealed-card">
          <div class="sealed-art-wrap">
            <img src="./assets/envelope-hero.jpg" alt="Enveloppe kraft scellée à la cire rouge entourée de branches de sapin" />
          </div>
          <p class="sealed-eyebrow">${escapeHtml(data.e || 'Secret Santa')}</p>
          <h1>Une enveloppe secrète pour ${escapeHtml(data.g)}</h1>
          <p class="sealed-note">
            Vérifie simplement que personne ne regarde par-dessus ton épaule avant de briser le sceau.
            Aucune donnée n’est enregistrée en ligne.
          </p>
          <button type="button" class="btn btn-primary btn-lg" id="btn-open-envelope">
            C’est bien moi (${escapeHtml(data.g)}) — briser le sceau
          </button>
        </div>
      </div>
    `;
    document.getElementById('btn-open-envelope').addEventListener('click', () => {
      state.reveal.opened = true;
      triggerPaperConfetti();
      renderRevealView();
    });
    return;
  }

  const companion = getParticipantCompanionMessage(data);
  const gcalUrl = buildGoogleCalendarUrl(data);
  const noteKey = getParticipantNoteKey(state.reveal.token);
  let savedNote = '';
  try {
    savedNote = localStorage.getItem(noteKey) || '';
  } catch {
    savedNote = '';
  }

  root.innerHTML = `
    <div class="reveal-wrapper">
      <div class="reveal-card">
        <div class="reveal-header">
          <p class="sealed-eyebrow">${escapeHtml(data.e || 'Secret Santa')}</p>
          <h1>Bonjour ${escapeHtml(data.g)} !</h1>
          <div class="reveal-target-box">
            <div class="reveal-target-label">Tu es le Secret Santa de</div>
            <div class="reveal-target-name">${escapeHtml(data.r)}</div>
          </div>
          <p class="field-hint">Chut ! Garde ce prénom bien secret jusqu’à l’échange.</p>
        </div>

        <div class="reveal-facts">
          <div class="fact-box">
            <div class="fact-label">Date de l’échange</div>
            <div class="fact-value">${escapeHtml(formatFrenchDate(data.d))}</div>
          </div>
          <div class="fact-box">
            <div class="fact-label">Budget indicatif</div>
            <div class="fact-value">${escapeHtml(data.b || 'Libre')}</div>
            <div class="fact-sub">Plafond doux, zéro obligation d’atteindre le max.</div>
          </div>
          ${
            data.h
              ? `<div class="fact-box span-full">
                   <div class="fact-label">Indice cadeau de ${escapeHtml(data.r)}</div>
                   <div class="fact-value">${escapeHtml(data.h)}</div>
                 </div>`
              : ''
          }
          ${
            data.n
              ? `<div class="fact-box span-full">
                   <div class="fact-label">Mot de l’organisateur</div>
                   <div class="fact-value" style="font-weight:500;">${escapeHtml(data.n)}</div>
                 </div>`
              : ''
          }
        </div>

        <section class="companion-box" aria-label="Rappel bienveillant">
          <div class="companion-top">
            <h2>${escapeHtml(companion.title)}</h2>
            <span class="companion-badge">${escapeHtml(companion.badge)}</span>
          </div>
          <p class="companion-msg">${escapeHtml(companion.body)}</p>
          <div class="companion-actions">
            <button type="button" class="btn btn-pine btn-sm" id="btn-participant-ics">
              Télécharger mes rappels doux (.ics)
            </button>
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(gcalUrl)}" target="_blank" rel="noopener">
              Ajouter le Jour J à Google Agenda
            </a>
          </div>
        </section>

        <section class="ideas-section" aria-label="Idées sans pression et carnet privé">
          <h3>Besoin d’une piste sans prise de tête ?</h3>
          <div class="idea-pills">
            <div class="idea-item">
              <strong>Une attention gourmande</strong>
              Thé ou café artisanal, confiture locale, chocolats ou biscuits maison.
            </div>
            <div class="idea-item">
              <strong>Un moment cocooning</strong>
              Joli carnet, livre de poche coup de cœur, bougie ou plante facile.
            </div>
            <div class="idea-item">
              <strong>Un geste personnel</strong>
              Une playlist commentée, un bocal de recettes ou une petite carte manuscrite.
            </div>
          </div>

          <div class="field">
            <label for="participant-private-note">
              <span>Mon carnet d’idées privé pour ${escapeHtml(data.r)}</span>
              <span class="field-hint">Enregistré uniquement sur cet appareil</span>
            </label>
            <textarea
              id="participant-private-note"
              placeholder="Note ici tes idées cadeaux, un magasin repéré, une idée de petit mot…"
            >${escapeHtml(savedNote)}</textarea>
          </div>
        </section>

        <div class="reveal-footer-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-close-envelope">
            Refermer l’enveloppe (masquer le nom)
          </button>
          <button type="button" class="link-btn" id="btn-create-own">
            Organiser mon propre Secret Santa
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-participant-ics').addEventListener('click', () => {
    exportParticipantRemindersIcs(data);
    showToast('Rappels bienveillants (.ics) téléchargés — nom masqué dans l’agenda !');
  });

  const noteArea = document.getElementById('participant-private-note');
  noteArea.addEventListener('input', (e) => {
    try {
      const val = e.target.value;
      if (val.trim()) {
        localStorage.setItem(noteKey, val);
      } else {
        localStorage.removeItem(noteKey);
      }
      updateRgpdStorageStatus();
    } catch {
      // Ignore private mode errors
    }
  });

  document.getElementById('btn-close-envelope').addEventListener('click', () => {
    state.reveal.opened = false;
    renderRevealView();
  });

  document.getElementById('btn-create-own').addEventListener('click', exitRevealMode);
}

function exitRevealMode() {
  state.reveal = { active: false, token: '', data: null, opened: false, error: '' };
  if (window.location.hash) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  renderApp();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function checkUrlHash() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#s=') && hash.length > 5) {
    const token = hash.slice(3);
    state.reveal.active = true;
    state.reveal.token = token;
    state.reveal.opened = false;
    state.reveal.error = '';
    try {
      const data = await decryptEnvelope(token);
      if (!data || !data.g || !data.r) {
        throw new Error('Données d’enveloppe incomplètes.');
      }
      state.reveal.data = data;
    } catch (err) {
      state.reveal.data = null;
      state.reveal.error = err.message || 'Lien invalide ou incomplet.';
    }
  } else {
    state.reveal.active = false;
  }
  renderApp();
}

/* ==========================================================================
   Organizer Actions
   ========================================================================== */

async function handleRunDraw() {
  state.errorMessage = '';

  const cleaned = state.participants
    .map((p) => ({
      ...p,
      name: p.name.trim(),
      hint: p.hint.trim()
    }))
    .filter((p) => p.name.length > 0);

  if (cleaned.length < 3) {
    state.errorMessage =
      'Renseignez au moins 3 prénoms (10 emplacements sont prêts pour votre groupe !) avant de lancer le tirage.';
    renderStep1();
    return;
  }

  // Check duplicate names (case-insensitive)
  const seen = new Set();
  for (const p of cleaned) {
    const norm = p.name.toLowerCase();
    if (seen.has(norm)) {
      state.errorMessage = `Le prénom « ${p.name} » apparaît deux fois. Ajoutez une initiale (ex. « ${p.name} B. ») pour éviter toute confusion.`;
      renderStep1();
      return;
    }
    seen.add(norm);
  }

  const drawResult = runSecretDraw(cleaned);
  if (!drawResult.ok) {
    state.errorMessage = drawResult.error;
    renderStep1();
    return;
  }

  const launchBtn = document.getElementById('btn-launch-draw');
  launchBtn.disabled = true;
  launchBtn.textContent = 'Scellement des enveloppes…';

  try {
    const envelopes = [];
    for (const pair of drawResult.pairs) {
      const payload = {
        v: 1,
        e: state.event.title.trim() || 'Secret Santa',
        d: state.event.date,
        b: state.event.budget.trim(),
        n: state.event.note.trim(),
        g: pair.giver.name,
        r: pair.receiver.name,
        h: pair.receiver.hint
      };
      const token = await encryptEnvelope(payload);
      envelopes.push({
        giverId: pair.giver.id,
        giverName: pair.giver.name,
        token,
        sent: false
      });
    }

    state.envelopes = envelopes;
    state.step = 2;
    state.openExclusionId = null;
    persistState();
    triggerPaperConfetti();
    renderOrganizerView();
    showToast(`${envelopes.length} enveloppes secrètes scellées avec succès !`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    state.errorMessage = `Erreur lors du chiffrement : ${err.message}`;
    renderStep1();
  } finally {
    launchBtn.disabled = false;
    launchBtn.textContent = 'Lancer le tirage secret';
  }
}

function buildShareMessageForEnvelope(env) {
  const url = buildEnvelopeUrl(env.token);
  const title = state.event.title.trim() || 'notre Secret Santa';
  const dateText = formatFrenchDate(state.event.date);
  const budgetText = state.event.budget.trim() ? ` (budget indicatif : ${state.event.budget.trim()})` : '';
  return (
    `Coucou ${env.giverName} !\n` +
    `Voici ton enveloppe secrète pour ${title} prévu le ${dateText}${budgetText}.\n` +
    `Aucun compte à créer — ouvre-la quand personne ne regarde ton écran :\n` +
    `${url}`
  );
}

function downloadBackupTxt() {
  const title = state.event.title.trim() || 'Secret Santa';
  const lines = [
    `SAUVEGARDE ORGANISATEUR — ${title.toUpperCase()}`,
    `Date : ${formatFrenchDate(state.event.date)} | Budget : ${state.event.budget || 'Libre'}`,
    `Note confidentialité : ces liens sont chiffrés, les attributions restent secrètes.`,
    '',
    ...state.envelopes.map((env, i) => `${i + 1}. ${env.giverName} :\n${buildEnvelopeUrl(env.token)}\n`)
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'liens-secrets-secret-santa.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Sauvegarde des liens chiffrés téléchargée.');
}

/* ==========================================================================
   RGPD Modal & Local Data Erasure
   ========================================================================== */

function countLocalDataItems() {
  let count = 0;
  try {
    if (localStorage.getItem(STORAGE_KEY)) count++;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(NOTE_PREFIX)) count++;
    }
  } catch {
    return 0;
  }
  return count;
}

function updateRgpdStorageStatus() {
  const el = document.getElementById('rgpd-storage-status');
  if (!el) return;
  const count = countLocalDataItems();
  if (count === 0) {
    el.textContent = 'Aucune donnée stockée actuellement sur cet appareil.';
  } else if (count === 1) {
    el.textContent = '1 élément enregistré localement sur cet appareil (brouillon ou carnet privé).';
  } else {
    el.textContent = `${count} éléments enregistrés localement sur cet appareil.`;
  }
}

function eraseAllLocalData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(NOTE_PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }

  state.participants = createEmptyParticipants(DEFAULT_COUNT);
  state.envelopes = [];
  state.sentReminders = {};
  state.step = 1;
  state.errorMessage = '';
  renderApp();
  showToast('Toutes les données locales ont été effacées.');
}

function openRgpdModal() {
  updateRgpdStorageStatus();
  const modal = document.getElementById('rgpd-modal');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeRgpdModal() {
  const modal = document.getElementById('rgpd-modal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
}

/* ==========================================================================
   Gentle Optional Snowfall Canvas
   ========================================================================== */

function initSnowfall() {
  const canvas = document.getElementById('snow-canvas');
  const toggleBtn = document.getElementById('btn-toggle-snow');
  const ctx = canvas.getContext('2d');
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let active = !prefersReduced;
  let flakes = [];
  let rafId = null;

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const count = Math.min(48, Math.max(18, Math.floor(window.innerWidth / 34)));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.4 + Math.random() * 2.4,
      vy: 0.35 + Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.35,
      alpha: 0.25 + Math.random() * 0.4
    }));
  }

  function tick() {
    if (!active) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const f of flakes) {
      f.y += f.vy;
      f.x += f.vx + Math.sin(f.y * 0.012) * 0.18;
      if (f.y > canvas.height + 6) {
        f.y = -6;
        f.x = Math.random() * canvas.width;
      }
      if (f.x > canvas.width + 6) f.x = -6;
      if (f.x < -6) f.x = canvas.width + 6;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(196, 139, 59, ${f.alpha * 0.45})`;
      ctx.fill();
    }
    rafId = requestAnimationFrame(tick);
  }

  function syncUi() {
    canvas.classList.toggle('is-active', active);
    toggleBtn.classList.toggle('is-active', active);
    toggleBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (active) {
      resize();
      cancelAnimationFrame(rafId);
      tick();
    } else {
      cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  window.addEventListener('resize', () => {
    if (active) resize();
  });

  toggleBtn.addEventListener('click', () => {
    active = !active;
    syncUi();
  });

  syncUi();
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

function bindEvents() {
  // Header brand -> return to organizer mode
  document.getElementById('brand-home-btn').addEventListener('click', () => {
    if (state.reveal.active) {
      exitRevealMode();
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  // RGPD modal triggers
  document.getElementById('btn-open-rgpd').addEventListener('click', openRgpdModal);
  document.getElementById('footer-open-rgpd').addEventListener('click', openRgpdModal);
  document.getElementById('btn-close-rgpd').addEventListener('click', closeRgpdModal);
  document.getElementById('rgpd-modal').addEventListener('click', (e) => {
    if (e.target.id === 'rgpd-modal') closeRgpdModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeRgpdModal();
  });
  document.getElementById('btn-erase-all-data').addEventListener('click', () => {
    eraseAllLocalData();
    closeRgpdModal();
  });
  document.getElementById('footer-erase-data').addEventListener('click', eraseAllLocalData);

  // Stepper navigation
  document.querySelectorAll('.step-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.step);
      if (target === 2 && state.envelopes.length === 0) return;
      state.step = target;
      persistState();
      renderOrganizerView();
    });
  });

  // Event metadata inputs
  const bindField = (id, key) => {
    document.getElementById(id).addEventListener('input', (e) => {
      state.event[key] = e.target.value;
      persistState();
    });
  };
  bindField('event-title', 'title');
  bindField('event-date', 'date');
  bindField('event-budget', 'budget');
  bindField('event-note', 'note');

  // Local storage opt-in checkbox
  document.getElementById('save-locally-checkbox').addEventListener('change', (e) => {
    state.saveLocally = e.target.checked;
    persistState();
    updateRgpdStorageStatus();
    if (!state.saveLocally) {
      showToast('Sauvegarde locale désactivée — brouillon retiré de cet appareil.');
    }
  });

  // Roster toolbar buttons
  document.getElementById('btn-fill-demo').addEventListener('click', () => {
    const fresh = DEMO_PARTICIPANTS.map((d, idx) => ({
      id: `demo_${idx + 1}`,
      name: d.name,
      hint: d.hint,
      exclusions: []
    }));
    // Add one realistic mutual exclusion (Camille <-> Lucas) as an example
    fresh[0].exclusions = [fresh[1].id];
    fresh[1].exclusions = [fresh[0].id];
    state.participants = fresh;
    state.errorMessage = '';
    state.openExclusionId = null;
    persistState();
    renderStep1();
    showToast('10 participants d’exemple remplis (dont 1 exclusion Camille ↔ Lucas) !');
  });

  document.getElementById('btn-add-participant').addEventListener('click', () => {
    if (state.participants.length >= 25) {
      showToast('Limite de 25 participants atteinte.');
      return;
    }
    state.participants.push({
      id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: '',
      hint: '',
      exclusions: []
    });
    persistState();
    renderStep1();
  });

  document.getElementById('btn-clear-roster').addEventListener('click', () => {
    state.participants = createEmptyParticipants(DEFAULT_COUNT);
    state.openExclusionId = null;
    state.errorMessage = '';
    persistState();
    renderStep1();
    showToast('Liste remise à 10 emplacements vides.');
  });

  // Participant list delegated inputs & actions
  const listEl = document.getElementById('participant-list');
  listEl.addEventListener('input', (e) => {
    const field = e.target.dataset.field;
    const id = e.target.dataset.id;
    if (!field || !id) return;
    const p = state.participants.find((item) => item.id === id);
    if (!p) return;
    p[field] = e.target.value;
    persistState();
    if (field === 'name') {
      const filledCount = state.participants.filter((x) => x.name.trim().length > 0).length;
      const badge = document.getElementById('participant-count-badge');
      badge.textContent = `${filledCount} / ${state.participants.length} prénoms renseignés`;
      badge.classList.toggle('is-incomplete', filledCount < 3);
    }
  });

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'open-excl') {
      const id = btn.dataset.id;
      state.openExclusionId = state.openExclusionId === id ? null : id;
      renderStep1();
    } else if (action === 'toggle-excl') {
      const giverId = btn.dataset.giver;
      const targetId = btn.dataset.target;
      const giver = state.participants.find((p) => p.id === giverId);
      if (!giver) return;
      if (giver.exclusions.includes(targetId)) {
        giver.exclusions = giver.exclusions.filter((x) => x !== targetId);
      } else {
        giver.exclusions.push(targetId);
      }
      persistState();
      renderStep1();
    } else if (action === 'remove-participant') {
      if (state.participants.length <= 3) return;
      const id = btn.dataset.id;
      state.participants = state.participants.filter((p) => p.id !== id);
      state.participants.forEach((p) => {
        p.exclusions = p.exclusions.filter((x) => x !== id);
      });
      if (state.openExclusionId === id) state.openExclusionId = null;
      persistState();
      renderStep1();
    }
  });

  // Launch draw
  document.getElementById('btn-launch-draw').addEventListener('click', handleRunDraw);

  // Step 2: Envelope actions
  document.getElementById('envelope-grid').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const idx = Number(btn.dataset.index);
    const env = state.envelopes[idx];
    if (!env) return;
    const action = btn.dataset.action;

    if (action === 'toggle-sent') {
      env.sent = !env.sent;
      persistState();
      renderStep2();
    } else if (action === 'copy-envelope') {
      const ok = await copyText(
        buildEnvelopeUrl(env.token),
        `Lien secret de ${env.giverName} copié !`
      );
      if (ok && !env.sent) {
        env.sent = true;
        persistState();
        renderStep2();
      }
    } else if (action === 'wa-envelope') {
      const msg = buildShareMessageForEnvelope(env);
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      env.sent = true;
      persistState();
      renderStep2();
    } else if (action === 'mail-envelope') {
      const subject = `Ton enveloppe secrète — ${state.event.title.trim() || 'Secret Santa'}`;
      const body = buildShareMessageForEnvelope(env);
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      env.sent = true;
      persistState();
      renderStep2();
    }
  });

  document.getElementById('btn-download-backup').addEventListener('click', downloadBackupTxt);
  document.getElementById('btn-go-reminders').addEventListener('click', () => {
    state.step = 3;
    persistState();
    renderOrganizerView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.getElementById('btn-redraw').addEventListener('click', () => {
    state.step = 1;
    persistState();
    renderOrganizerView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Step 3: Tone pills & reminder actions
  document.querySelectorAll('.tone-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.reminderTone = pill.dataset.tone;
      persistState();
      renderStep3();
    });
  });

  document.getElementById('btn-organizer-ics').addEventListener('click', () => {
    exportOrganizerRemindersIcs(state.event);
    showToast('Agenda des rappels organisateur (.ics) téléchargé !');
  });

  document.getElementById('reminder-timeline').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const milestoneId = btn.dataset.milestone;
    const milestones = buildOrganizerReminders(state.event, state.reminderTone);
    const m = milestones.find((item) => item.id === milestoneId);
    if (!m) return;

    if (action === 'toggle-reminder-done') {
      state.sentReminders[milestoneId] = !state.sentReminders[milestoneId];
      persistState();
      renderStep3();
    } else if (action === 'copy-reminder') {
      await copyText(m.text, `Message « ${m.whenLabel} » copié !`);
      state.sentReminders[milestoneId] = true;
      persistState();
      renderStep3();
    } else if (action === 'wa-reminder') {
      window.open(`https://wa.me/?text=${encodeURIComponent(m.text)}`, '_blank', 'noopener');
      state.sentReminders[milestoneId] = true;
      persistState();
      renderStep3();
    } else if (action === 'mail-reminder') {
      const subject = `${state.event.title.trim() || 'Secret Santa'} — ${m.title}`;
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(m.text)}`;
      state.sentReminders[milestoneId] = true;
      persistState();
      renderStep3();
    }
  });

  // Hash change listener for opening envelopes
  window.addEventListener('hashchange', checkUrlHash);
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */

loadSavedState();
bindEvents();
initSnowfall();
checkUrlHash();
