/**
 * The thank-you page's countdown (see ThankYouPage.js): the card fades in,
 * the number counts down, then the visitor is sent to the page's next step.
 * The next step is the lead routing service's redirect when there is one (the form left it in sessionStorage
 * under "ps.next" a moment ago), else the page's own (data-go-url). With neither, the page just stays.
 */
const page = document.getElementById('o-thanks');
const seconds = Number(page.dataset.seconds) || 5;
const number = document.getElementById('o-th-n');
const words = document.getElementById('o-th-s');

/** The routing service's redirect for this visitor: used once, and only if it is recent and a web link. */
function takeRoutedNext() {
  try {
    const { url, at } = JSON.parse(sessionStorage.getItem('ps.next') || 'null') || {};
    sessionStorage.removeItem('ps.next');
    return /^https?:\/\//i.test(url || '') && Date.now() - at < 10 * 60 * 1000 ? url : '';
  } catch {
    return '';
  }
}

const routed = takeRoutedNext();
const goUrl = routed || page.dataset.goUrl;
if (routed) {
  const button = document.getElementById('o-th-btn');
  if (button) {
    button.href = routed;
    button.textContent = 'Continue';
  } else {
    // The page itself had no next step, so it has no countdown to show: a plain line instead.
    const note = document.createElement('p');
    note.className = 'o-th-foot';
    note.textContent = 'Taking you to the next step…';
    page.querySelector('.o-th-l')?.append(note);
  }
}

requestAnimationFrame(() => requestAnimationFrame(() => page.classList.add('on')));

if (goUrl) {
  const start = Date.now();
  let shown = seconds;
  const timer = setInterval(() => {
    const elapsed = Date.now() - start;
    if (elapsed >= seconds * 1000) {
      clearInterval(timer);
      window.location.href = goUrl;
      return;
    }
    const left = seconds - Math.floor(elapsed / 1000);
    if (left === shown) return;
    shown = left;
    if (number) number.textContent = String(left);
    if (words) words.textContent = left === 1 ? '1 second' : `${left} seconds`;
  }, 100);
}
