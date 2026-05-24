/* ============================================
   Bataille — game logic + animations
   ============================================ */

(() => {
  'use strict';

  // ---------- Cards / deck ----------

  const SUITS = ['♠', '♥', '♦', '♣'];
  const RED_SUITS = new Set(['♥', '♦']);
  const RANK_LABELS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  const rankStr = (r) => RANK_LABELS[r] || String(r);
  const isRed = (card) => RED_SUITS.has(card.suit);

  function newDeck() {
    const d = [];
    for (const s of SUITS) {
      for (let r = 2; r <= 14; r++) d.push({ suit: s, rank: r });
    }
    return d;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ---------- State ----------

  const state = {
    p1Draw: [],   // top of pile = end of array
    p2Draw: [],
    p1Won:  [],
    p2Won:  [],
    spoils: [],   // cards staked during ties, claimed by next non-tie winner
    busy: false,
    over: false,
  };

  // ---------- DOM refs ----------

  const els = {
    p1Draw: document.getElementById('p1-draw'),
    p2Draw: document.getElementById('p2-draw'),
    p1Won:  document.getElementById('p1-won'),
    p2Won:  document.getElementById('p2-won'),
    p1DrawCount: document.getElementById('p1-draw-count'),
    p2DrawCount: document.getElementById('p2-draw-count'),
    p1WonCount:  document.getElementById('p1-won-count'),
    p2WonCount:  document.getElementById('p2-won-count'),
    slot1: document.getElementById('slot-1'),
    slot2: document.getElementById('slot-2'),
    overlay: document.getElementById('overlay'),
    actionButton: document.getElementById('action-button'),
    gameOver: document.getElementById('game-over'),
    gameOverTitle: document.getElementById('game-over-title'),
    gameOverSubtitle: document.getElementById('game-over-subtitle'),
    restartButton: document.getElementById('restart-button'),
    phaseToast: document.getElementById('phase-toast'),
    spoilsIndicator: document.getElementById('spoils-indicator'),
    spoilsCount: document.getElementById('spoils-count'),
  };

  // ---------- Utility ----------

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function rectCenter(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  // ---------- Pile rendering ----------

  function renderPile(pileEl, count, faceDown = true) {
    pileEl.innerHTML = '';
    if (count === 0) {
      pileEl.classList.add('empty');
      return;
    }
    pileEl.classList.remove('empty');
    // Number of visible "physical" cards in the stack scales with count, capped.
    // Each card is ~0.18mm thick, so 26 cards ≈ a chunky stack.
    const visible = Math.min(Math.max(2, Math.ceil(count / 3)), 10);
    for (let i = 0; i < visible; i++) {
      const c = document.createElement('div');
      c.className = 'pile-card ' + (faceDown ? 'back' : 'face');
      // 2px Y per layer for a real "deck of cards" thickness; tiny X jitter so edges aren't perfectly aligned.
      const offX = (Math.sin(i * 1.7) * 0.7) - 0.35;
      const offY = -i * 1.8;
      c.style.transform = `translate(${offX}px, ${offY}px)`;
      c.style.zIndex = String(i);
      pileEl.appendChild(c);
    }
  }

  function renderAllPiles() {
    renderPile(els.p1Draw, state.p1Draw.length, true);
    renderPile(els.p2Draw, state.p2Draw.length, true);
    renderPile(els.p1Won,  state.p1Won.length,  true);
    renderPile(els.p2Won,  state.p2Won.length,  true);
    els.p1DrawCount.textContent = state.p1Draw.length;
    els.p2DrawCount.textContent = state.p2Draw.length;
    els.p1WonCount.textContent  = state.p1Won.length;
    els.p2WonCount.textContent  = state.p2Won.length;
    updateSpoilsIndicator();
  }

  function updateSpoilsIndicator() {
    if (state.spoils.length > 0) {
      els.spoilsIndicator.hidden = false;
      els.spoilsCount.textContent = state.spoils.length;
    } else {
      els.spoilsIndicator.hidden = true;
    }
  }

  function totalCards(player) {
    return player === 1
      ? state.p1Draw.length + state.p1Won.length
      : state.p2Draw.length + state.p2Won.length;
  }

  // ---------- Card element factory ----------

  function makeCardEl(card) {
    const el = document.createElement('div');
    el.className = 'card';
    const colorClass = isRed(card) ? 'red' : 'black';
    el.innerHTML = `
      <div class="card-inner">
        <div class="card-back"></div>
        <div class="card-face ${colorClass}">
          <div class="corner tl">
            <span class="rank">${rankStr(card.rank)}</span>
            <span class="suit">${card.suit}</span>
          </div>
          <div class="center-suit">${card.suit}</div>
          <div class="corner br">
            <span class="rank">${rankStr(card.rank)}</span>
            <span class="suit">${card.suit}</span>
          </div>
        </div>
      </div>
    `;
    return el;
  }

  function placeAt(el, x, y, extra = '') {
    el.style.transform = `translate(${x}px, ${y}px) ${extra}`;
  }

  // ---------- Animation primitives ----------

  function animate(el, keyframes, options) {
    return el.animate(keyframes, { fill: 'forwards', ...options }).finished;
  }

  /**
   * Move a card from one viewport point to another, with optional rotation
   * and an arc lift (negative y bump). Promise resolves when done.
   */
  async function moveCard(el, fromX, fromY, toX, toY, {
    duration = 500,
    rotate = 0,
    lift = 0,
    easing = 'cubic-bezier(0.22, 1, 0.36, 1)',
  } = {}) {
    const midX = (fromX + toX) / 2;
    const midY = (fromY + toY) / 2 - lift;
    const keyframes = [
      { transform: `translate(${fromX}px, ${fromY}px) rotate(0deg)` },
      { transform: `translate(${midX}px, ${midY}px) rotate(${rotate / 2}deg)`, offset: 0.5 },
      { transform: `translate(${toX}px, ${toY}px) rotate(${rotate}deg)` },
    ];
    await animate(el, keyframes, { duration, easing });
    placeAt(el, toX, toY, `rotate(${rotate}deg)`);
  }

  // ---------- Core round logic ----------

  async function playRound() {
    if (state.busy || state.over) return;
    if (state.p1Draw.length === 0 || state.p2Draw.length === 0) return;

    state.busy = true;
    els.actionButton.disabled = true;

    const c1 = state.p1Draw.pop();
    const c2 = state.p2Draw.pop();

    // Update pile counters immediately (cards are flying)
    els.p1DrawCount.textContent = state.p1Draw.length;
    els.p2DrawCount.textContent = state.p2Draw.length;
    renderPile(els.p1Draw, state.p1Draw.length, true);
    renderPile(els.p2Draw, state.p2Draw.length, true);

    // Compute positions
    const p1DeckP = rectCenter(els.p1Draw);
    const p2DeckP = rectCenter(els.p2Draw);
    const slot1P  = rectCenter(els.slot1);
    const slot2P  = rectCenter(els.slot2);

    // Build cards face-down at deck positions
    const el1 = makeCardEl(c1);
    const el2 = makeCardEl(c2);
    els.overlay.appendChild(el1);
    els.overlay.appendChild(el2);
    placeAt(el1, p1DeckP.x, p1DeckP.y);
    placeAt(el2, p2DeckP.x, p2DeckP.y);

    // tiny pause so the browser commits the start position
    await wait(20);

    // Both cards fly to battle slots simultaneously with a slight lift
    await Promise.all([
      moveCard(el1, p1DeckP.x, p1DeckP.y, slot1P.x, slot1P.y, { duration: 480, lift: 30 }),
      moveCard(el2, p2DeckP.x, p2DeckP.y, slot2P.x, slot2P.y, { duration: 480, lift: 30 }),
    ]);

    // Simultaneous flip
    el1.classList.add('flipped');
    el2.classList.add('flipped');
    await wait(620);

    // Determine outcome
    let winner = 0;
    if (c1.rank > c2.rank) winner = 1;
    else if (c2.rank > c1.rank) winner = 2;

    if (winner === 0) {
      // ---------- TIE — cards become spoils ----------
      showToast('Égalité — mise en jeu');
      el1.classList.add('loser');
      el2.classList.add('loser');
      state.spoils.push(c1, c2);
      updateSpoilsIndicator();

      await wait(700);

      // Park the cards: small "drift" upward stacking off to the side of battle
      const overlayRect = els.overlay.getBoundingClientRect();
      const parkX = overlayRect.width / 2 + 130; // right of center
      const parkY = overlayRect.height / 2 - 80;
      // Stagger by spoils count
      const stackIdx = state.spoils.length / 2;
      await Promise.all([
        moveCard(el1, slot1P.x, slot1P.y, parkX, parkY + stackIdx * 3, {
          duration: 450, rotate: -8 + Math.random() * 4,
        }),
        moveCard(el2, slot2P.x, slot2P.y, parkX + 4, parkY + stackIdx * 3 - 2, {
          duration: 450, rotate: 6 + Math.random() * 4,
        }),
      ]);
      // Fade and remove (the spoils indicator tracks them)
      await animate(el1, [{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease-out' });
      await animate(el2, [{ opacity: 1 }, { opacity: 0 }], { duration: 0 });
      el1.remove();
      el2.remove();
      hideToast();
    } else {
      // ---------- WINNER ----------
      const winEl  = winner === 1 ? el1 : el2;
      const loseEl = winner === 1 ? el2 : el1;
      winEl.classList.add('winner');
      loseEl.classList.add('loser');

      await wait(550);

      // Collect spoils into the win
      const claimed = [c1, c2, ...state.spoils];
      state.spoils.length = 0;
      updateSpoilsIndicator();

      const targetPile = winner === 1 ? els.p1Won : els.p2Won;
      const targetP    = rectCenter(targetPile);

      // Flip cards back as they travel home, with a slight rotation for flair
      const flightDuration = 600;
      // Trigger the un-flip (back to face-down) by removing .flipped
      winEl.classList.remove('flipped');
      loseEl.classList.remove('flipped');
      // remove winner glow during flight
      winEl.classList.remove('winner');

      const winnerRot = (winner === 1 ? -1 : 1) * (4 + Math.random() * 4);
      const loserRot  = (winner === 1 ? -1 : 1) * (-6 - Math.random() * 4);

      // Slight delay so loser trails the winner (feels intentional)
      const winnerMove = moveCard(
        winEl,
        winner === 1 ? slot1P.x : slot2P.x,
        winner === 1 ? slot1P.y : slot2P.y,
        targetP.x,
        targetP.y,
        { duration: flightDuration, rotate: winnerRot, lift: 40 }
      );
      await wait(90);
      const loserMove = moveCard(
        loseEl,
        winner === 1 ? slot2P.x : slot1P.x,
        winner === 1 ? slot2P.y : slot1P.y,
        targetP.x + 3,
        targetP.y + 2,
        { duration: flightDuration, rotate: loserRot, lift: 30 }
      );

      await Promise.all([winnerMove, loserMove]);

      // Commit to model and re-render
      if (winner === 1) state.p1Won.push(...claimed);
      else              state.p2Won.push(...claimed);

      el1.remove();
      el2.remove();

      // Update the destination pile visual (and counters)
      renderAllPiles();

      // small "thump" pulse on the receiving pile
      pulsePile(targetPile);
    }

    // ---------- Phase transitions ----------

    // If a player ran out completely, game over
    if (totalCards(1) === 0 || totalCards(2) === 0) {
      endGame();
      return;
    }

    // Per-player recycle: if either player's draw is empty but they still have
    // a won pile, fold the won pile back into a (shuffled) new draw pile.
    const needs1 = state.p1Draw.length === 0 && state.p1Won.length > 0;
    const needs2 = state.p2Draw.length === 0 && state.p2Won.length > 0;
    if (needs1 || needs2) {
      await wait(300);
      showToast('Recyclage des plis');
      await recycleWon({ p1: needs1, p2: needs2 });
      await wait(200);
      hideToast();
    }

    state.busy = false;
    els.actionButton.disabled = false;
  }

  async function recycleWon({ p1 = false, p2 = false } = {}) {
    // Animate the won pile flying across to become the new draw pile.
    const moveWon = async (wonEl, drawEl) => {
      const wonRect  = rectCenter(wonEl);
      const drawRect = rectCenter(drawEl);
      const dx = drawRect.x - wonRect.x;
      const dy = drawRect.y - wonRect.y;
      await wonEl.animate(
        [
          { transform: 'translate(0,0) rotate(0deg)' },
          { transform: `translate(${dx * 0.6}px, ${dy * 0.6}px) rotate(${dx > 0 ? 8 : -8}deg)`, offset: 0.55 },
          { transform: `translate(${dx}px, ${dy}px) rotate(0deg)` },
        ],
        { duration: 550, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      ).finished;
      wonEl.style.transform = '';
      wonEl.getAnimations().forEach((a) => a.cancel());
    };

    const tasks = [];
    if (p1) tasks.push(moveWon(els.p1Won, els.p1Draw));
    if (p2) tasks.push(moveWon(els.p2Won, els.p2Draw));
    await Promise.all(tasks);

    // Shuffle on recycle so play stays varied across cycles
    if (p1) { state.p1Draw = shuffle([...state.p1Won]); state.p1Won = []; }
    if (p2) { state.p2Draw = shuffle([...state.p2Won]); state.p2Won = []; }

    renderAllPiles();
  }

  function pulsePile(pileEl) {
    pileEl.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.06)' },
        { transform: 'scale(1)' },
      ],
      { duration: 280, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
    );
  }

  // ---------- Phase toast ----------

  let toastTimer = null;
  function showToast(text) {
    els.phaseToast.textContent = text;
    els.phaseToast.hidden = false;
  }
  function hideToast() {
    els.phaseToast.hidden = true;
  }

  // ---------- Game over ----------

  function endGame() {
    state.over = true;
    state.busy = true;
    els.actionButton.disabled = true;

    const p1Total = totalCards(1);
    const p2Total = totalCards(2);
    let winner;
    if (p1Total > p2Total) winner = 1;
    else if (p2Total > p1Total) winner = 2;
    else winner = 0;

    if (winner === 0) {
      els.gameOverTitle.textContent = 'Égalité parfaite';
      els.gameOverSubtitle.textContent = 'Aucun vainqueur';
    } else {
      els.gameOverTitle.textContent = 'Victoire !';
      els.gameOverSubtitle.textContent = `Joueur ${winner} remporte la partie`;
    }
    setTimeout(() => { els.gameOver.hidden = false; }, 400);
  }

  // ---------- Setup ----------

  function newGame() {
    const deck = shuffle(newDeck());
    state.p1Draw = deck.slice(0, 26);
    state.p2Draw = deck.slice(26);
    state.p1Won = [];
    state.p2Won = [];
    state.spoils = [];
    state.busy = false;
    state.over = false;
    els.overlay.innerHTML = '';
    els.gameOver.hidden = true;
    hideToast();
    renderAllPiles();
    els.actionButton.disabled = false;
  }

  // ---------- Wire up ----------

  els.actionButton.addEventListener('click', playRound);
  els.restartButton.addEventListener('click', newGame);

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (state.over) newGame();
      else playRound();
    }
  });

  window.addEventListener('resize', () => {
    // Re-render piles so any positional assumptions are fresh
    renderAllPiles();
  });

  newGame();
})();
