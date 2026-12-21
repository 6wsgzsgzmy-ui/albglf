// Écrans de menu : accueil, partie rapide, carrière, boutique, défis, options, statistiques.
import { COURSES, coursePar, courseLength, courseById } from '../game/courses.js';
import { TOURNAMENTS, SHARES, rankFor, isUnlocked, leaderboard } from '../game/career.js';
import { EQUIP } from '../game/clubs.js';
import { CHALLENGES, COURSE_ORDER, totalStars, groupUnlocked, starsNeeded } from '../game/challenges.js';

export const EMOJI = { chenes: '🌳', pinede: '🌲', sakura: '🌸', erables: '🍁', lagon: '🏝️', links: '🌊', canyon: '🌵', fjord: '🏔️', alpins: '⛰️', volcan: '🌋' };
const BIRD = '<svg class="bird" viewBox="0 0 64 40"><path d="M2 22 C14 10 24 8 32 20 C40 8 50 10 62 22 C50 18 42 20 34 30 L32 34 L30 30 C22 20 14 18 2 22Z" fill="#ffd54a"/></svg>';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euro = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';
const stars = (n, max = 3) => '★'.repeat(n) + '<span style="opacity:.25">' + '★'.repeat(max - n) + '</span>';
const diffStars = (d) => '●'.repeat(d) + '<span style="opacity:.3">' + '●'.repeat(5 - d) + '</span>';

function courseBg(c) {
  return `background: linear-gradient(160deg, ${c.t.sky.zenith} 0%, ${c.t.sky.horizon} 45%, ${c.t.col.fair1} 46%, ${c.t.col.rough} 100%)`;
}

export class Menus {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('screens');
  }
  get save() { return this.app.save; }

  show(html, cls = '') {
    this.el.innerHTML = `<div class="screen ${cls}">${html}</div>`;
    return this.el.firstChild;
  }
  hide() { this.el.innerHTML = ''; }

  on(root, sel, fn) {
    root.querySelectorAll(sel).forEach((b) => b.addEventListener('click', (e) => { this.app.sound.unlock(); this.app.sound.play('ui'); fn(b, e); }));
  }

  // ---------- accueil ----------
  title() {
    const cur = this.save.career.current;
    const root = this.show(`
      <div class="logo" style="font-size:56px">${BIRD}ALBATROS<small>GOLF 3D</small></div>
      <div class="menu">
        <button class="btn" data-go="career"><span class="ico">🏆</span><span>Carrière<span class="sub">${cur ? 'Tournoi en cours — reprendre' : '10 tournois, gains et équipement'}</span></span></button>
        <button class="btn" data-go="challenges"><span class="ico">🎯</span><span>Défis<span class="sub">${totalStars(this.save)} / ${CHALLENGES.length * 3} étoiles</span></span></button>
        <button class="btn" data-go="quick"><span class="ico">⛳</span><span>Partie rapide<span class="sub">10 parcours au choix</span></span></button>
        <button class="btn" data-go="editor"><span class="ico">🛠️</span><span>Éditeur de parcours<span class="sub">${(this.save.custom || []).length ? `${this.save.custom.length} parcours créé${this.save.custom.length > 1 ? 's' : ''}` : 'Créez et partagez vos trous'}</span></span></button>
        <div class="row" style="gap:8px">
          <button class="btn small" style="flex:1" data-go="options">⚙️ Options</button>
          <button class="btn small" style="flex:1" data-go="stats">📊 Stats</button>
          <button class="btn small" style="flex:1" data-go="help">❓ Aide</button>
        </div>
      </div>
      <div class="footer-note">${this.app.offlineReady ? '✅ Prêt à jouer hors ligne' : 'Jeu jouable hors ligne'}${this.app.standalone ? '' : ' · Ajoutez-le à l’écran d’accueil via Partager'}</div>
    `, 'title');
    this.on(root, '[data-go]', (b) => (b.dataset.go === 'editor' ? this.app.editor.list() : this[b.dataset.go]()));
  }

  help() {
    this.app.modal(`
      <h3>Comment jouer</h3>
      <div class="desc">
      <p><b>Viser :</b> glissez le doigt horizontalement sur la scène. Glissez verticalement pour régler la distance visée (l’anneau jaune montre le point de chute sans vent).</p>
      <p><b>Swing en 3 touches :</b> touchez <b>SWING</b> pour lancer la jauge, touchez à nouveau pour fixer la <b>puissance</b> (le repère blanc indique la puissance pour atteindre la cible), puis une 3ᵉ fois quand le curseur revient dans la <b>zone blanche</b> : trop tôt ou trop tard = slice ou hook. Au-delà de 100 %, la zone se rétrécit.</p>
      <p><b>Effet :</b> touchez la petite balle : en haut = lift (plus de roulé), en bas = rétro (la balle s’arrête), à gauche/droite = balle qui tourne.</p>
      <p><b>Vent, pente et lie :</b> la flèche indique le vent (plus fort en hauteur). Le rough, le bunker et les pentes réduisent distance et précision. Le dénivelé jusqu’au drapeau est affiché.</p>
      <p><b>Green :</b> la grille animée montre la pente (bleu = plat, rouge = fort). 🎥 change de vue, ⛳ revise le drapeau.</p>
      <p><b>Pendant le vol :</b> touchez l’écran pour accélérer.</p>
      </div>
      <div class="actions"><button class="btn primary" data-close>Compris !</button></div>`);
  }

  // ---------- partie rapide ----------
  quick() {
    const q = this.save.quick;
    const best = this.save.stats.best || {};
    const cards = COURSES.map((c) => `
      <button class="course ${q.course === c.id ? 'on' : ''}" data-course="${c.id}" style="${courseBg(c)}">
        <div class="emo">${EMOJI[c.id]}</div>
        <div class="cn">${esc(c.name)}</div>
        <div class="cp">${esc(c.place)}</div>
        <div class="meta"><span>${diffStars(c.difficulty)}</span><span>Par ${coursePar(c)} · ${(courseLength(c) / 1000).toFixed(1)} km${best[c.id] !== undefined ? ` · 🏅 ${best[c.id] > 0 ? '+' + best[c.id] : best[c.id] === 0 ? 'E' : best[c.id]}` : ''}</span></div>
      </button>`).join('');
    const c = courseById(q.course);
    const root = this.show(`
      <div class="topbar"><button class="back" data-back>‹ Retour</button><h2>Partie rapide</h2></div>
      <div class="courses">${cards}</div>
      <div class="panel" style="margin-top:10px">
        <div class="desc" id="q-desc">${esc(c.desc)}</div>
        <div class="label">Trous</div>
        <div class="row">
          <div class="seg" id="seg-holes"><button data-v="all" class="${q.holes === 'all' ? 'on' : ''}">9 trous</button><button data-v="front" class="${q.holes === 'front' ? 'on' : ''}">Trous 1-3</button><button data-v="one" class="${q.holes === 'one' ? 'on' : ''}">Un trou</button></div>
          <div class="seg ${q.holes === 'one' ? '' : 'hidden'}" id="seg-hole">${[...Array(9)].map((_, i) => `<button data-v="${i}" class="${q.hole === i ? 'on' : ''}">${i + 1}</button>`).join('')}</div>
        </div>
        <div class="label">Vent</div>
        <div class="seg" id="seg-wind"><button data-v="calm" class="${q.wind === 'calm' ? 'on' : ''}">Calme</button><button data-v="normal" class="${q.wind === 'normal' ? 'on' : ''}">Normal</button><button data-v="strong" class="${q.wind === 'strong' ? 'on' : ''}">Fort</button></div>
        <div class="row" style="margin-top:12px"><button class="btn primary" style="flex:1" data-play>Jouer ⛳</button></div>
      </div>
    `);
    this.on(root, '[data-back]', () => this.title());
    this.on(root, '[data-course]', (b) => {
      q.course = b.dataset.course;
      root.querySelectorAll('.course').forEach((x) => x.classList.toggle('on', x === b));
      root.querySelector('#q-desc').textContent = courseById(q.course).desc;
    });
    const seg = (id, fn) => this.on(root, `#${id} button`, (b) => {
      root.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle('on', x === b));
      fn(b.dataset.v);
    });
    seg('seg-holes', (v) => { q.holes = v; root.querySelector('#seg-hole').classList.toggle('hidden', v !== 'one'); });
    seg('seg-hole', (v) => { q.hole = +v; });
    seg('seg-wind', (v) => { q.wind = v; });
    this.on(root, '[data-play]', () => { this.app.persist(); this.app.startQuick(); });
  }

  // ---------- carrière ----------
  career(tab = 'events') {
    const car = this.save.career;
    const rank = rankFor(car.wins);
    const cur = car.current;
    let body = '';
    if (tab === 'events') {
      body = `<div class="tlist">${TOURNAMENTS.map((T, i) => {
        const c = courseById(T.course);
        const ev = car.events[T.id] || {};
        const un = isUnlocked(car, i);
        const medal = ev.best === 1 ? '🥇' : ev.best === 2 ? '🥈' : ev.best === 3 ? '🥉' : ev.best ? `${ev.best}ᵉ` : '';
        return `<button class="tcard ${un ? '' : 'locked'}" data-t="${i}" ${un ? '' : 'disabled'}>
          <div class="row" style="justify-content:space-between"><span class="tn">${EMOJI[c.id]} ${esc(T.name)}</span><span class="medal">${medal}</span></div>
          <div class="tm">${esc(c.name)} · ${esc(c.place)}</div>
          <div class="tr"><span>Dotation ${euro(T.purse)}</span><span>${un ? (ev.wins ? `🏆 ×${ev.wins}` : 'Ouvert') : '🔒 Top 3 au tournoi précédent'}</span></div>
        </button>`;
      }).join('')}</div>`;
    } else if (tab === 'shop') {
      body = `<div class="shop">${Object.entries(EQUIP).map(([k, E]) => {
        const lv = car.equip[k] || 0;
        const next = lv + 1 < E.levels.length ? lv + 1 : null;
        const L = E.levels[lv];
        const stat = k === 'ball' ? `Distance +${Math.round((L.dist - 1) * 100)} % · Effet +${Math.round((L.spin - 1) * 100)} %` : k === 'putter' ? `Précision ×${L.acc.toFixed(2)}` : `Puissance ${Math.round(L.speed * 100)} % · Précision ×${L.acc.toFixed(2)}`;
        return `<div class="item">
          <div class="row" style="justify-content:space-between"><span class="in">${esc(E.name)}</span><span class="tm">${esc(L.label)}</span></div>
          <div class="tm" style="color:var(--muted);font-size:12.5px;font-weight:700">${esc(E.desc)}</div>
          <div class="lvl">${E.levels.map((_, i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</div>
          <div class="tm" style="font-size:12.5px;font-weight:800">${stat}</div>
          ${next ? `<button class="btn small gold" data-buy="${k}" ${car.money < E.prices[next] ? 'disabled' : ''}>Améliorer — ${euro(E.prices[next])}</button>` : '<div class="badge" style="text-align:center">Niveau max</div>'}
        </div>`;
      }).join('')}</div>`;
    }
    const root = this.show(`
      <div class="topbar"><button class="back" data-back>‹ Retour</button><h2>Carrière</h2></div>
      <div class="panel">
        <div class="career-head">
          <div style="font-size:20px;font-weight:900">${esc(this.save.settings.name)}</div>
          <span class="badge">${rank.name}</span>
          <span style="flex:1"></span>
          <span class="money">💰 ${euro(car.money)}</span>
        </div>
        <div class="tm" style="color:var(--muted);font-weight:700;font-size:13px;margin-top:4px">${car.wins} victoire${car.wins > 1 ? 's' : ''} · gains cumulés ${euro(car.earnings || 0)}</div>
        ${cur ? `<button class="btn primary" style="margin-top:10px;width:100%" data-resume>▶ Reprendre : ${esc(TOURNAMENTS[cur.t].name)} — trou ${cur.hole + 1}/9</button>` : ''}
        <div class="tabs"><div class="seg"><button data-tab="events" class="${tab === 'events' ? 'on' : ''}">Tournois</button><button data-tab="shop" class="${tab === 'shop' ? 'on' : ''}">Boutique</button></div></div>
        ${body}
      </div>
    `);
    this.on(root, '[data-back]', () => this.title());
    this.on(root, '[data-tab]', (b) => this.career(b.dataset.tab));
    this.on(root, '[data-resume]', () => this.app.resumeTournament());
    this.on(root, '[data-t]', (b) => this.tournamentIntro(+b.dataset.t));
    this.on(root, '[data-buy]', (b) => {
      const k = b.dataset.buy;
      const lv = car.equip[k] || 0;
      const price = EQUIP[k].prices[lv + 1];
      if (car.money >= price) {
        car.money -= price;
        car.equip[k] = lv + 1;
        this.app.sound.play('coin');
        this.app.persist();
        this.career('shop');
      }
    });
  }

  tournamentIntro(i) {
    const T = TOURNAMENTS[i];
    const c = courseById(T.course);
    const car = this.save.career;
    if (car.current && car.current.t !== i) {
      this.app.confirm(`Un tournoi est en cours (${TOURNAMENTS[car.current.t].name}). L’abandonner ?`, 'Abandonner', () => { car.current = null; this.app.persist(); this.tournamentIntro(i); });
      return;
    }
    this.app.modal(`
      <h3>${EMOJI[c.id]} ${esc(T.name)}</h3>
      <div class="desc" style="text-align:center">${esc(c.name)} — ${esc(c.place)}<br>9 trous · Par ${coursePar(c)} · 8 joueurs</div>
      <div class="big">${euro(T.purse)}</div>
      <div class="desc" style="text-align:center">Vainqueur : ${euro(T.purse * SHARES[0])} · 2ᵉ : ${euro(T.purse * SHARES[1])} · 3ᵉ : ${euro(T.purse * SHARES[2])}<br>Bonus : birdies, eagles et trous en un rapportent des primes.<br>Terminez dans le top 3 pour débloquer le tournoi suivant.</div>
      <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" data-start>Commencer</button></div>`,
      (root) => this.on(root, '[data-start]', () => { this.app.closeModal(); this.app.startTournament(i); }));
  }

  // ---------- défis ----------
  challenges() {
    const s = this.save;
    const total = totalStars(s);
    const groups = COURSE_ORDER.map((cid) => {
      const c = courseById(cid);
      const un = groupUnlocked(s, cid);
      const list = CHALLENGES.filter((ch) => ch.course === cid);
      const got = list.reduce((a, ch) => a + (s.challenges[ch.id] || 0), 0);
      return `<div class="panel" style="margin-bottom:10px;${un ? '' : 'opacity:.55'}">
        <div class="row" style="justify-content:space-between"><b style="font-size:17px">${EMOJI[cid]} ${esc(c.name)}</b><span class="stars">${got}/9 ★</span></div>
        ${un ? '' : `<div class="tm" style="color:var(--muted);font-weight:700;font-size:13px">🔒 ${starsNeeded(cid)} étoiles requises</div>`}
        <div class="tlist" style="margin-top:8px">${list.map((ch) => `
          <button class="tcard" data-ch="${ch.id}" ${un ? '' : 'disabled'}>
            <div class="row" style="justify-content:space-between"><span class="tn">${esc(ch.title)}</span><span class="stars">${stars(s.challenges[ch.id] || 0)}</span></div>
            <div class="tm">${esc(ch.desc)}</div>
            <div class="tm">Trou ${ch.hole + 1}</div>
          </button>`).join('')}</div>
      </div>`;
    }).join('');
    const root = this.show(`
      <div class="topbar"><button class="back" data-back>‹ Retour</button><h2>Défis</h2><span class="badge">★ ${total} / ${CHALLENGES.length * 3}</span></div>
      <div style="width:100%;max-width:980px">${groups}</div>
    `);
    this.on(root, '[data-back]', () => this.title());
    this.on(root, '[data-ch]', (b) => this.app.startChallenge(CHALLENGES.find((c) => c.id === b.dataset.ch)));
  }

  // ---------- options ----------
  options(fromGame = false) {
    const st = this.save.settings;
    const seg = (key, opts) => `<div class="seg" data-key="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(st[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const shirts = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#212121', '#ffffff', '#ec407a', '#00acc1'];
    const html = `
      <div class="label">Graphismes</div>${seg('quality', [['auto', 'Auto'], ['haute', 'Haute'], ['moyenne', 'Moyenne'], ['basse', 'Basse']])}
      <div class="label">Son</div>${seg('sound', [[true, 'Activé'], [false, 'Coupé']])}
      <div class="label">Difficulté de la jauge</div>${seg('difficulty', [['facile', 'Facile'], ['normal', 'Normale'], ['pro', 'Pro']])}
      <div class="label">Aide à la visée</div>${seg('aimAssist', [[true, 'Trajectoire'], [false, 'Aucune']])}
      <div class="label">Ligne de putt</div>${seg('puttLine', [['none', 'Aucune'], ['partial', 'Partielle'], ['full', 'Complète']])}
      <div class="label">Unités</div>${seg('units', [['m', 'Mètres'], ['yd', 'Yards']])}
      ${fromGame ? '' : `
      <div class="label">Nom du joueur</div><input id="opt-name" maxlength="18" value="${esc(st.name)}" style="width:100%;font:inherit;font-weight:800;font-size:16px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.08);color:#fff">
      <div class="label">Couleur du polo</div><div class="row">${shirts.map((c) => `<button data-shirt="${c}" style="width:34px;height:34px;border-radius:50%;background:${c};border:3px solid ${st.shirt === c ? '#ffd54a' : 'rgba(255,255,255,.4)'}"></button>`).join('')}</div>
      <div class="label">Progression</div><button class="btn small" data-reset style="border-color:rgba(255,90,95,.6)">Réinitialiser toute la progression</button>`}
    `;
    const bind = (root) => {
      root.querySelectorAll('.seg[data-key]').forEach((sg) => {
        sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
          const key = sg.dataset.key;
          let v = b.dataset.v;
          if (v === 'true') v = true; else if (v === 'false') v = false;
          st[key] = v;
          sg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
          this.app.applySettings();
          this.app.sound.play('tick');
        }));
      });
      const nm = root.querySelector('#opt-name');
      if (nm) nm.addEventListener('change', () => { st.name = nm.value.trim() || 'Joueur'; this.app.persist(); });
      root.querySelectorAll('[data-shirt]').forEach((b) => b.addEventListener('click', () => {
        st.shirt = b.dataset.shirt;
        root.querySelectorAll('[data-shirt]').forEach((x) => (x.style.borderColor = x === b ? '#ffd54a' : 'rgba(255,255,255,.4)'));
        this.app.applySettings();
      }));
      const rs = root.querySelector('[data-reset]');
      if (rs) rs.addEventListener('click', () => this.app.confirm('Effacer la carrière, les défis et les statistiques ?', 'Tout effacer', () => { this.app.resetProgress(); this.title(); }));
    };
    if (fromGame) {
      this.app.modal(`<h3>Options</h3>${html}<div class="actions"><button class="btn primary" data-close>OK</button></div>`, bind);
    } else {
      const root = this.show(`<div class="topbar"><button class="back" data-back>‹ Retour</button><h2>Options</h2></div><div class="panel">${html}</div>`);
      this.on(root, '[data-back]', () => { this.app.persist(); this.title(); });
      bind(root);
    }
  }

  stats() {
    const s = this.save.stats;
    const avg = s.holes ? (s.strokes / s.holes).toFixed(2) : '—';
    const best = Object.entries(s.best || {}).map(([id, v]) => `<tr><td class="l">${EMOJI[id]} ${esc(courseById(id).name)}</td><td>${v > 0 ? '+' + v : v === 0 ? 'E' : v}</td></tr>`).join('');
    const root = this.show(`
      <div class="topbar"><button class="back" data-back>‹ Retour</button><h2>Statistiques</h2></div>
      <div class="panel">
        <table class="sc">
          <tr><td class="l">Parcours joués (9 trous)</td><td>${s.rounds}</td></tr>
          <tr><td class="l">Trous joués</td><td>${s.holes}</td></tr>
          <tr><td class="l">Moyenne de coups par trou</td><td>${avg}</td></tr>
          <tr><td class="l">Trous en un</td><td>${s.aces}</td></tr>
          <tr><td class="l">Albatros</td><td>${s.albatross}</td></tr>
          <tr><td class="l">Eagles</td><td>${s.eagles}</td></tr>
          <tr><td class="l">Birdies</td><td>${s.birdies}</td></tr>
          <tr><td class="l">Pars</td><td>${s.pars}</td></tr>
          <tr><td class="l">Plus long drive sur le fairway</td><td>${s.longestDrive ? s.longestDrive + ' m' : '—'}</td></tr>
        </table>
        ${best ? `<div class="label">Meilleurs scores (9 trous)</div><table class="sc">${best}</table>` : ''}
      </div>`);
    this.on(root, '[data-back]', () => this.title());
  }

  // ---------- fenêtres de fin de trou / partie ----------
  scorecardHTML(course, results, holes) {
    const hs = holes || course.holes.map((_, i) => i);
    const cell = (r, par) => {
      if (!r) return '<td></td>';
      const d = r.strokes - par;
      const cls = d <= -2 ? 'sc-eagle' : d === -1 ? 'sc-bird' : d >= 1 ? 'sc-bogey' : '';
      return `<td class="${cls}">${r.strokes}</td>`;
    };
    const byHole = {};
    results.forEach((r) => (byHole[r.hole] = r));
    const parT = hs.reduce((a, i) => a + course.holes[i].par, 0);
    const played = results.filter((r) => hs.includes(r.hole));
    const tot = played.reduce((a, r) => a + r.strokes, 0);
    const parPlayed = played.reduce((a, r) => a + r.par, 0);
    const rel = tot - parPlayed;
    return `<table class="sc">
      <tr><th class="l">Trou</th>${hs.map((i) => `<th>${i + 1}</th>`).join('')}<th>Tot</th></tr>
      <tr><td class="l" style="color:var(--muted)">Par</td>${hs.map((i) => `<td style="color:var(--muted)">${course.holes[i].par}</td>`).join('')}<td style="color:var(--muted)">${parT}</td></tr>
      <tr class="you"><td class="l">Vous</td>${hs.map((i) => cell(byHole[i], course.holes[i].par)).join('')}<td>${tot}<br><small>${rel === 0 ? 'E' : rel > 0 ? '+' + rel : rel}</small></td></tr>
    </table>`;
  }

  leaderboardHTML(cur, final = false) {
    const rows = leaderboard(cur, this.save.settings.name);
    const n = cur.scores.length;
    return `<table class="sc">
      <tr><th>Pos</th><th class="l">Joueur</th><th>Score</th><th>Trous</th></tr>
      ${rows.map((r) => `<tr class="${r.you ? 'you' : ''}"><td>${r.pos}</td><td class="l">${r.flag} ${esc(r.name)}</td><td>${r.toPar === 0 ? 'E' : r.toPar > 0 ? '+' + r.toPar : r.toPar}</td><td>${final ? 'F' : n}</td></tr>`).join('')}
    </table>`;
  }
}
