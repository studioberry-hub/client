// Страница Prime: карточки возможностей и подарок друзьям из шапки раздела.
import { S, errText, userOf } from '../store';
import { esc } from '../util';
import { giftPrime, hasPrimePlan, socialUser } from '../social';
import { openModal, toast } from '../overlays';

function meSocial() {
  return (S.me.id != null ? socialUser(S.me.id) : null) || (S.me.key ? socialUser(S.me.key) : null);
}

function featureCard(image: string, title: string, text: string): string {
  return `<article class="cv2-prime__card">
    <div class="cv2-prime__copy">
      <h2>${title}</h2>
      <p>${text}</p>
    </div>
    <img src="${image}" alt="">
  </article>`;
}

export function renderPrimeHead(): string {
  return `<div class="cv2-head__title"><span class="cv2-head__name">Prime</span></div>
    <div class="cv2-head__tools">
      <button type="button" class="cv2-btn is-ghost is-sm" data-act="prime-gift-open">Подарить Prime</button>
    </div>`;
}

export function renderPrimeBody(): string {
  const prime = hasPrimePlan();
  return `<div class="cv2-prime">
    <section class="cv2-prime__intro">
      <img src="../../assets/prime/prime-sub.png" alt="">
      <div>
        <div class="cv2-prime__kicker">Подписка Undefined Client</div>
        <h1>Prime</h1>
        <p>Обложка профиля, значок подписчика и два буста любимого сервера. Новые возможности появятся позже.</p>
        <p class="cv2-prime__note">Подписку сейчас нельзя купить. Можно попросить администрацию предоставить Prime для теста.</p>
        <p>${prime ? 'Prime уже активен на этом аккаунте.' : 'На этом аккаунте Prime пока нет.'}</p>
      </div>
    </section>
    <h2 class="cv2-prime__section">Что нового</h2>
    ${featureCard('../../assets/prime/custom-profiles.png', 'Свой профиль', 'Обложка карточки и оформление профиля.')}
    ${featureCard('../../assets/prime/server-tags.png', 'Теги серверов', 'Короткий тег рядом с именем в чатах и списках.')}
    ${featureCard('../../assets/prime/streams-prime.png', 'Трансляции', 'Без Prime показ экрана до 720p и 30 кадров в секунду. С Prime — высокое качество.')}
  </div>`;
}

function giftRows(prime: boolean, giftsLeft: number): string {
  if (!S.friends.friends.length) return '<div class="cv2-side__empty">Сначала добавьте друзей.</div>';
  return S.friends.friends
    .map((friend) => {
      const user = userOf(friend.id);
      const site = S.userKeys.get(friend.id) || String(friend.id);
      return `<button type="button" class="cv2-prime__gift" data-gift-uid="${esc(site)}" ${prime && giftsLeft > 0 ? '' : 'disabled'}>
        <span>${esc(user.username)}</span>
        <b>Подарить</b>
      </button>`;
    })
    .join('');
}

function openGiftModal(): void {
  const social = meSocial();
  const prime = hasPrimePlan();
  const giftsLeft = prime ? Number(social?.primeGiftsLeft ?? 10) : 0;
  const hint = prime
    ? `Можно подарить Prime друзьям. Осталось подарков: ${giftsLeft}.`
    : 'Подарить Prime может только действующий подписчик.';
  openModal({
    title: 'Подарить Prime',
    sub: hint,
    width: 420,
    body: `<div class="cv2-prime__gifts">${giftRows(prime, giftsLeft)}</div>`,
    onMount: (box, close) => {
      box.querySelectorAll<HTMLButtonElement>('[data-gift-uid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = btn.dataset.giftUid || '';
          if (!uid || btn.disabled) return;
          btn.disabled = true;
          try {
            const left = await giftPrime(uid);
            toast(`Prime подарен. Осталось подарков: ${left}`, 'success');
            close();
          } catch (error) {
            btn.disabled = false;
            toast(errText(error), 'error');
          }
        });
      });
    },
  });
}

export async function onPrimeAct(act: string, _el: HTMLElement): Promise<boolean> {
  if (act === 'prime-gift-open') {
    openGiftModal();
    return true;
  }
  return false;
}
