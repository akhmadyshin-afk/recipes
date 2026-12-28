/* «Что приготовить?» — приложение (дизайн A «Тетрадь») */
(function () {
  'use strict';

  const app = document.getElementById('app');
  let DATA = null;
  let byId = new Map();
  let q = '';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').trim();

  // ------- выбранные продукты (хранятся в браузере) -------
  let sel = new Set();
  try { sel = new Set(JSON.parse(localStorage.getItem('cook_selected') || '[]')); } catch (e) { sel = new Set(); }
  const saveSel = () => { try { localStorage.setItem('cook_selected', JSON.stringify([...sel])); } catch (e) {} };

  function plural(n, one, few, many) {
    const n10 = n % 10, n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return few;
    return many;
  }
  const nProducts = (n) => n + ' ' + plural(n, 'продукт', 'продукта', 'продуктов');

  // ------- совпадение рецепта с выбранными продуктами -------
  function match(r) {
    let m = 0;
    const missing = [];
    for (const i of r.ings) { if (sel.has(i.id)) m++; else missing.push(i); }
    const total = sel.size;
    return { r, m, total, pct: total ? m / total : 0, missing };
  }

  // ------- подбор рецептов: >70% выбранных продуктов -------
  function jac(A, B) {
    let inter = 0;
    for (const x of A) if (B.has(x)) inter++;
    const uni = A.size + B.size - inter;
    return uni ? inter / uni : 1;
  }

  // Берём до 10 лучших, но не даём списку состоять из почти одинаковых блюд
  function diversify(pool, maxN) {
    const out = [], sets = [];
    for (const x of pool) {
      if (out.length >= maxN) break;
      const s = new Set(x.r.ings.map((i) => i.id));
      if (sets.every((t) => jac(s, t) < 0.86)) { out.push(x); sets.push(s); }
    }
    return out;
  }

  function pickRecipes() {
    const all = DATA.recipes.filter((r) => r.kind === 'main').map(match).map((x) => ({ ...x, exact: x.total > 0 && x.pct > 0.70 }));
    const exact = all.filter((x) => x.exact).sort((a, b) => b.pct - a.pct || b.m - a.m || a.r.time - b.r.time);
    const near = all.filter((x) => !x.exact && x.pct > 0).sort((a, b) => b.pct - a.pct || b.m - a.m || a.r.time - b.r.time);
    let out = exact.slice(0, 10);
    if (out.length < 5) {
      // добираем ближайшие, чтобы показать 5–10 карточек (честно помечаем)
      for (const x of near) { if (out.length >= 5) break; out.push(x); }
      out = diversify(out, 10);
      // добить до 5, если разнообразие урезало список
      for (const x of exact.concat(near)) {
        if (out.length >= 5) break;
        if (!out.some((y) => y.r.id === x.r.id)) out.push(x);
      }
    } else {
      // разнообразим подборку по всему списку точных совпадений
      const div = diversify(exact, 10);
      for (const x of exact) {
        if (div.length >= 5) break;
        if (!div.some((y) => y.r.id === x.r.id)) div.push(x);
      }
      out = div;
    }
    return { exactCount: exact.length, list: out.slice(0, 10) };
  }

  // ------- салаты и закуски из остатков -------
  function snacksFor(leftSet, limit) {
    const leftSize = leftSet.size;
    const snacks = DATA.recipes.filter((r) => r.kind === 'snack');
    const scored = snacks.map((r) => {
      let cov = 0, extra = 0;
      for (const i of r.ings) {
        if (leftSet.has(i.id)) cov++;
        else if (!sel.has(i.id)) extra++;
      }
      return { r, cov, extra, leftSize };
    });
    scored.sort((a, b) => b.cov - a.cov || a.extra - b.extra || a.r.title.localeCompare(b.r.title, 'ru'));
    return scored.filter((x) => x.cov > 0).slice(0, limit || 10);
  }

  // ================== ГЛАВНАЯ: ВЫБОР ПРОДУКТОВ ==================
  function categorySelectedCount(cat) { return cat.items.filter((p) => sel.has(p.id)).length; }

  function catalogHtml() {
    const query = norm(q);
    let html = '';
    for (const cat of DATA.products) {
      const items = cat.items.filter((p) => !query || norm(p.name).includes(query));
      if (query && !items.length) continue;
      const cs = categorySelectedCount(cat);
      html += `<section class="catblock" data-cat="${cat.id}">
        <h3>${cat.emoji} ${esc(cat.title)} <span class="cnt">${query ? items.length + ' найдено' : 'выбрано ' + cs}</span></h3>
        <div class="chips">${items.map((p) => `<button class="chip${sel.has(p.id) ? ' on' : ''}" data-pid="${p.id}" type="button"><span class="em">${p.emoji}</span>${esc(p.name)}</button>`).join('')}</div>
      </section>`;
    }
    if (!html) html = '<p class="empty">Ничего не нашлось. Попробуйте другой запрос.</p>';
    return html;
  }

  function barHtml() {
    const n = sel.size;
    const names = [...sel].map((id) => { for (const c of DATA.products) for (const p of c.items) if (p.id === id) return p.name; return id; });
    return `<div class="selinfo">Выбрано: <b>${n}</b> ${plural(n, 'продукт', 'продукта', 'продуктов')}
        <div class="selnames">${n ? esc(names.join(' · ')) : 'Отметьте продукты, которые есть дома'}</div>
      </div>
      ${n ? '<button class="btn ghost" id="clearBtn" type="button">Сбросить</button>' : ''}
      <button class="btn" id="goBtn" type="button" ${n ? '' : 'disabled'}>Подобрать рецепты →</button>`;
  }

  function renderHome() {
    app.innerHTML = `
      <div class="kicker">Мой холодильник</div>
      <h1>Что у нас есть?</h1>
      <p class="lead">Отметьте продукты — найдём 5–10 рецептов, в которых больше 70% ваших продуктов. А из того, что останется, предложим салаты и закуски.</p>
      <div class="searchbox"><input id="search" type="search" placeholder="Найти продукт…" value="${esc(q)}" autocomplete="off"></div>
      <div id="cats">${catalogHtml()}</div>
      <p class="basics" style="margin-top:10px">Соль, перец, сахар и воду считаем всегда имеющимися на кухне — отмечать их не нужно.</p>
      <div class="stickybar"><div class="stickyin" id="bar">${barHtml()}</div></div>`;

    const search = document.getElementById('search');
    search.addEventListener('input', () => {
      q = search.value;
      document.getElementById('cats').innerHTML = catalogHtml();
    });
    document.getElementById('cats').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      const id = chip.dataset.pid;
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      saveSel();
      if (search.value.trim()) {
        // при поиске перерисовываем каталог, фокус возвращаем в поиск
        document.getElementById('cats').innerHTML = catalogHtml();
      } else {
        chip.classList.toggle('on');
        const block = chip.closest('.catblock');
        if (block) {
          const cat = DATA.products.find((c) => c.id === block.dataset.cat);
          const cnt = block.querySelector('.cnt');
          if (cnt) cnt.textContent = 'выбрано ' + categorySelectedCount(cat);
        }
      }
      document.getElementById('bar').innerHTML = barHtml();
    });
    document.getElementById('bar').addEventListener('click', (e) => {
      if (e.target.id === 'clearBtn') { sel.clear(); saveSel(); renderHome(); }
      if (e.target.id === 'goBtn' && sel.size) { location.hash = '#/results'; }
    });
  }

  // ================== РЕЗУЛЬТАТЫ ==================
  function matchBlock(x, approx) {
    return `<div class="match${approx ? ' approx' : ''}">${x.m}/${x.total}<small>${Math.round(x.pct * 100)}%${approx ? ' · ближайший' : ''}</small></div>`;
  }

  function remCard(x, leftSize) {
    const missingNames = x.r.ings.filter((i) => !sel.has(i.id) && !leftSetGlobal.has(i.id)).map((i) => i.name);
    return `<a class="rem" href="#/recipe/${x.r.id}">
      <img src="${x.r.img}" alt="" loading="lazy">
      <b>${esc(x.r.title)}</b>
      <small>${x.r.time} мин · <span class="ok">${x.cov} из ${leftSize} ${plural(leftSize, 'остатка', 'остатков', 'остатков')}</span></small>
      ${missingNames.length ? `<small>докупить: ${esc(missingNames.slice(0, 3).join(', '))}${missingNames.length > 3 ? '…' : ''}</small>` : ''}
    </a>`;
  }
  let leftSetGlobal = new Set();

  function renderResults() {
    if (!sel.size) {
      app.innerHTML = `<div class="toprow"><a class="back" href="#/">←</a></div>
        <h1>Пока ничего не выбрано</h1>
        <p class="lead">Отметьте продукты, которые есть дома, — подберём рецепты.</p>
        <a class="btn" href="#/" style="display:inline-block;text-decoration:none">Выбрать продукты</a>`;
      return;
    }
    const { exactCount, list } = pickRecipes();
    const best = list[0];
    let html = `<div class="toprow"><a class="back" href="#/" title="Изменить продукты">←</a><span class="pill">${nProducts(sel.size)} · ${list.length} ${plural(list.length, 'рецепт', 'рецепта', 'рецептов')}</span></div>
      <div class="kicker">Подбор</div>
      <h1>Вот что можно приготовить</h1>
      <p class="sub">В каждом точном рецепте — больше 70% ваших продуктов.</p>`;

    if (exactCount < 5) {
      html += `<div class="note">Точных рецептов (≥ 70% ваших продуктов) — <b>${exactCount}</b>. Показаны ближайшие подходящие, ниже порога: смотрите процент в карточке. Чем меньше и «дружнее» набор, тем больше точных совпадений.</div>`;
    }

    for (const x of list) {
      const miss = x.missing.map((i) => i.name);
      html += `<a class="rcard${x.exact ? '' : ' approx'}" href="#/recipe/${x.r.id}">
        <img src="${x.r.img}" alt="" loading="lazy">
        <div class="rinfo">
          <div class="rname">${esc(x.r.title)}</div>
          <div class="rmeta">${x.r.time} мин · ${x.r.serv} ${plural(x.r.serv, 'порция', 'порции', 'порций')}${miss.length ? ' · докупить: ' + esc(miss.slice(0, 4).join(', ')) + (miss.length > 4 ? '…' : '') : ''}</div>
        </div>
        ${matchBlock(x, !x.exact)}
      </a>`;
    }

    // Остатки после лучшего рецепта → салаты и закуски
    const usedByBest = new Set(best.r.ings.map((i) => i.id));
    const left = new Set([...sel].filter((id) => !usedByBest.has(id)));
    leftSetGlobal = left;

    if (left.size) {
      const snacks = snacksFor(left, 10);
      const names = [...left].map((id) => { for (const c of DATA.products) for (const p of c.items) if (p.id === id) return p.name; return id; });
      html += `<div class="remhead">Из остатков — салаты и закуски <small>${snacks.length} ${plural(snacks.length, 'шт.', 'шт.', 'шт.')}</small></div>
        <div class="leftchips">${names.map((n) => `<span class="lchip">${esc(n)}</span>`).join('')}</div>`;
      if (snacks.length) {
        html += '<div class="rems">' + snacks.map((x) => remCard(x, left.size)).join('') + '</div>';
      } else {
        html += '<p class="lead">Из этих остатков простых закусок не нашлось — но они отлично пойдут к любому блюду.</p>';
      }
    } else {
      html += `<div class="note">Лучший рецепт использует все выбранные продукты — ничего не остаётся 🎉</div>`;
    }
    html += `<div class="detail-actions"><a class="btn ghost" href="#/" style="text-decoration:none">← Изменить продукты</a></div>`;
    app.innerHTML = html;
  }

  // ================== КАРТОЧКА РЕЦЕПТА ==================
  function renderRecipe(id) {
    const r = byId.get(id);
    if (!r) { app.innerHTML = '<h1>Рецепт не найден</h1><p><a href="#/">На главную</a></p>'; return; }
    const x = match(r);
    const isSnack = r.kind === 'snack';
    const hasSel = sel.size > 0;
    const pct = Math.round(x.pct * 100);

    let html = `
      <div class="toprow"><a class="back" href="#/results" title="Назад">←</a></div>
      <div class="cover">
        <img src="${r.img}" alt="${esc(r.title)}">
      </div>
      <div class="dbody">
        <div class="kicker">${isSnack ? 'Закуска' : 'Рецепт'}</div>
        <h1>${esc(r.title)}</h1>
        <div class="dmeta">
          <span class="dtag">⏱ ${r.time} мин</span>
          <span class="dtag">🍽 ${r.serv} ${plural(r.serv, 'порция', 'порции', 'порций')}</span>
          ${hasSel ? `<span class="dtag ${x.pct > 0.70 ? 'ok' : 'warn'}">${x.pct > 0.70 ? '✓' : '≈'} ${x.m} из ${x.total} продуктов · ${pct}%</span>` : ''}
        </div>
        ${hasSel ? `<div class="progress"><i style="width:${Math.min(100, pct)}%"></i></div>` : ''}
        ${hasSel && x.missing.length ? `<div class="note">Докупить: <b>${esc(x.missing.map((i) => i.name).join(', '))}</b></div>` : ''}
        <div class="cols">
          <div class="panel">
            <h2>Ингредиенты</h2>
            <ul class="ing">${r.ings.map((i) => {
              const have = !hasSel || sel.has(i.id);
              return `<li class="${have ? '' : 'miss'}"><span class="mark">${hasSel ? (have ? '✓' : '+') : '•'}</span><span class="em">${i.emoji}</span><span>${esc(i.name)}</span><span class="qty">${esc(i.qty)}</span></li>`;
            }).join('')}</ul>
            <p class="basics">Соль, перец, сахар и вода — по вкусу.</p>
          </div>
          <div class="panel">
            <h2>Приготовление</h2>
            <ol class="steps">${r.steps.map((s, i) => {
              const si = r.step_imgs && r.step_imgs[i];
              return `<li>${si ? `<img class="stimg" src="${si}" alt="" loading="lazy">` : ''}${esc(s)}</li>`;
            }).join('')}</ol>
          </div>
        </div>`;

    // Остатки после этого рецепта
    if (!isSnack && hasSel) {
      const used = new Set(r.ings.map((i) => i.id));
      const left = new Set([...sel].filter((pid) => !used.has(pid)));
      leftSetGlobal = left;
      if (left.size) {
        const names = [...left].map((pid) => { for (const c of DATA.products) for (const p of c.items) if (p.id === pid) return p.name; return pid; });
        const snacks = snacksFor(left, 10);
        html += `<div class="remhead">Осталось: ${left.size} ${plural(left.size, 'продукт', 'продукта', 'продуктов')} <small>салаты и закуски из остатков</small></div>
          <div class="leftchips">${names.map((n) => `<span class="lchip">${esc(n)}</span>`).join('')}</div>`;
        html += '<div class="rems">' + snacks.map((s) => remCard(s, left.size)).join('') + '</div>';
      } else {
        html += `<div class="note">Этот рецепт использует все выбранные продукты — приятного аппетита! 🎉</div>`;
      }
    }

    html += `<div class="detail-actions">
        <a class="btn ghost" href="#/results" style="text-decoration:none">← Все рецепты</a>
        <a class="btn ghost" href="#/" style="text-decoration:none">Изменить продукты</a>
      </div>
    </div>`;
    app.innerHTML = html;
  }

  // ================== О ПРИЛОЖЕНИИ ==================
  function renderAbout() {
    app.innerHTML = `<div class="toprow"><a class="back" href="#/" title="Назад">←</a></div>
      <div class="kicker">Как это работает</div>
      <h1>Что приготовить?</h1>
      <div class="about">
        <p>Приложение помогает приготовить что-то из продуктов, которые уже есть дома.</p>
        <h2>1. Отметьте продукты</h2>
        <p>Обычные продукты из магазина: молочные, мясо и птица, рыба, мучные изделия, масло, овощи и зелень, фрукты, крупы, яйца, консервы, соусы. Соль, перец, сахар и воду считаем всегда имеющимися. Никакой экзотики.</p>
        <h2>2. Получите 5–10 рецептов</h2>
        <p>Показываем блюда, в которых больше 70% выбранных вами продуктов. У каждого рецепта — рисунок, список продуктов с количеством и пошаговая инструкция. Если точных совпадений меньше пяти, добавляем ближайшие и честно помечаем их процент.</p>
        <h2>3. Используйте остатки</h2>
        <p>Продукты, которые не вошли в выбранный рецепт, — это «остатки». Из них подбираем до 10 салатов и закусок, чтобы максимально всё использовать.</p>
        <h2>Подбор</h2>
        <p>Совпадение = сколько ваших продуктов входит в рецепт, делённое на число выбранных. «Докупить» — продукты рецепта, которых нет в вашем списке.</p>
        <h2>Данные</h2>
        <p>В приложении ${DATA.recipes.length} рецептов и закусок (из них ${DATA.recipes.filter((r) => r.kind === 'snack').length} салатов и закусок) и ${DATA.products.reduce((s, c) => s + c.items.length, 0)} продуктов. Фото блюд и действий — настоящие, из открытых источников в интернете; у каждого шага — подсказка-картинка, как резать, жарить или варить. Всё работает локально, без интернета; выбор продуктов сохраняется в браузере.</p>
      </div>`;
  }

  // ================== РОУТЕР ==================
  function router() {
    if (!DATA) return;
    const raw = location.hash || '#/';
    const qi = raw.indexOf('?');
    if (qi >= 0) {
      const params = new URLSearchParams(raw.slice(qi + 1));
      const s = params.get('sel');
      if (s) {
        const valid = new Set();
        for (const c of DATA.products) for (const p of c.items) valid.add(p.id);
        sel = new Set(s.split(',').filter((id) => valid.has(id)));
        saveSel();
      }
      history.replaceState(null, '', raw.slice(0, qi));
    }
    const h = raw.split('?')[0];
    window.scrollTo(0, 0);
    if (h.startsWith('#/recipe/')) renderRecipe(decodeURIComponent(h.slice(9)));
    else if (h.startsWith('#/results')) renderResults();
    else if (h.startsWith('#/about')) renderAbout();
    else renderHome();
  }
  window.addEventListener('hashchange', router);

  if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => {}); }

  fetch('data.json').then((r) => r.json()).then((d) => {
    DATA = d;
    byId = new Map(d.recipes.map((r) => [r.id, r]));
    // чистим сохранённый выбор от несуществующих продуктов
    const valid = new Set();
    for (const c of d.products) for (const p of c.items) valid.add(p.id);
    for (const id of [...sel]) if (!valid.has(id)) sel.delete(id);
    router();
  }).catch(() => {
    app.innerHTML = '<h1>Не удалось загрузить данные</h1><p>Проверьте, что файл data.json лежит рядом с index.html.</p>';
  });
})();
