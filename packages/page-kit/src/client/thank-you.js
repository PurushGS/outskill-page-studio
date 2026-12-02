/**
 * The thank-you page's countdown (see ThankYouPage.js): the card fades in,
 * the number counts down, then the visitor is sent to the page's next step.
 * With no next step (no data-go-url) the page just stays.
 */
const page = document.getElementById('o-thanks');
const goUrl = page.dataset.goUrl;
const seconds = Number(page.dataset.seconds) || 5;
const number = document.getElementById('o-th-n');
const words = document.getElementById('o-th-s');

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
    number.textContent = String(left);
    words.textContent = left === 1 ? '1 second' : `${left} seconds`;
  }, 100);
}
