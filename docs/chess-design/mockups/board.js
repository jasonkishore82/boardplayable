// Static mockup helper: draws a board from a FEN, and wires the review bar (board theme, light/dark).
// Not production code. Phase 3 builds the real board in React.

const PIECES = '../../../frontend/public/assets/chess/pieces/cburnett/';
const FILES = 'abcdefgh';

function pieceSrc(ch) {
  const colour = ch === ch.toUpperCase() ? 'w' : 'b';
  return `${PIECES}${colour}${ch.toUpperCase()}.svg`;
}

/** opts: { fen, last: ['e2','e4'], select: 'c4', dots: [...], captures: [...], check: 'e7' } */
function drawBoard(el, opts) {
  const rows = opts.fen.split(' ')[0].split('/');
  const marks = (sq) => {
    const m = [];
    if (opts.last?.includes(sq)) m.push('last');
    if (opts.select === sq) m.push('select');
    if (opts.dots?.includes(sq)) m.push('dot');
    if (opts.captures?.includes(sq)) m.push('capture');
    if (opts.check === sq) m.push('check');
    return m;
  };
  el.innerHTML = '';
  rows.forEach((row, r) => {
    const rank = 8 - r;
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++) el.append(square(f++, rank, null, marks));
      } else {
        el.append(square(f++, rank, ch, marks));
      }
    }
  });
}

function square(f, rank, piece, marks) {
  const sq = FILES[f] + rank;
  const div = document.createElement('div');
  div.className = ['sq', (f + rank) % 2 === 1 ? 'dark' : 'light', ...marks(sq)].join(' ');
  if (f === 0) div.insertAdjacentHTML('beforeend', `<span class="rank">${rank}</span>`);
  if (rank === 1) div.insertAdjacentHTML('beforeend', `<span class="file">${FILES[f]}</span>`);
  if (piece) div.insertAdjacentHTML('beforeend', `<img class="piece" src="${pieceSrc(piece)}" alt="">`);
  return div;
}

/** Captured pieces as small icons: 'pp' etc. */
function drawCaptured(el, pieces) {
  el.innerHTML = `<span class="tray">${[...pieces].map((p) => `<img src="${pieceSrc(p)}" alt="">`).join('')}</span>`;
}

// Review bar: remembers the choice across the three mockups.
function wireReviewBar() {
  const root = document.querySelector('[data-chess]');
  const html = document.documentElement;
  // ?board=walnut&theme=light opens a mockup in a given look.
  for (const [key, val] of new URLSearchParams(location.search)) {
    if (key === 'board' || key === 'theme') localStorage.setItem(`mock-${key}`, val);
  }
  const apply = () => {
    root.dataset.board = localStorage.getItem('mock-board') || 'slate';
    html.dataset.theme = localStorage.getItem('mock-theme') || 'dark';
    document.querySelectorAll('.review [data-set]').forEach((b) => {
      const [key, val] = b.dataset.set.split(':');
      b.setAttribute('aria-pressed', String((key === 'board' ? root.dataset.board : html.dataset.theme) === val));
    });
  };
  document.querySelectorAll('.review [data-set]').forEach((b) =>
    b.addEventListener('click', () => {
      const [key, val] = b.dataset.set.split(':');
      localStorage.setItem(`mock-${key}`, val);
      apply();
    }),
  );
  apply();
}

window.Mock = { drawBoard, drawCaptured, wireReviewBar, pieceSrc };
