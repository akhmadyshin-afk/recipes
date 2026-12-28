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

  // ------- подбор по категориям (супы, вторые, салаты, закуски) -------
  function setJac(A, B) {
    let inter = 0;
    for (const x of A) if (B.has(x)) inter++;
    const uni = A.size + B.size - inter;
    return uni ? inter / uni : 1;
  }

  const COURSES = [
    { id: 'soup', title: 'Супы', emoji: '🍲' },
    { id: 'main', title: 'Вторые блюда', emoji: '🍽' },
    { id: 'salad', title: 'Салаты', emoji: '🥗' },
    { id: 'snack', title: 'Закуски', emoji: '🥪' },
  ];
  const STOPW = new Set(['с', 'со', 'и', 'из', 'в', 'на', 'по', 'для', 'под', 'суп', 'салат', 'закуска', 'рецепт']);
  function titleTokens(t) {
    return new Set(String(t).toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter((w) => w.length > 2 && !STOPW.has(w)));
  }
  function courseOf(r) {
    if (r.course) return r.course;
    const t = r.title.toLowerCase().replace(/ё/g, 'е');
    if (t.includes('суп') || /(^|[^а-я])уха([^а-я]|$)/.test(t) || t.includes('рассольник') || /(^|[^а-я])щи([^а-я]|$)/.test(t) || t.includes('солянк') || t.includes('окрошк') || t.includes('борщ')) return 'soup';
    if (t.includes('салат') || t.includes('винегрет')) return 'salad';
    if (r.kind === 'snack') return 'snack';
    return 'main';
  }

  // До 8 блюд категории; блюда должны заметно отличаться и составом, и названием
  function pickGroup(pool, maxN) {
    if (!pool.length) return [];
    const items = pool.map((x) => ({ x, ing: new Set(x.r.ings.map((i) => i.id)), tok: titleTokens(x.r.title) }));
    let last = [];
    for (const thr of [0.5, 0.6, 0.7, 0.8, 1.01]) {
      const picked = [];
      for (const c of items) {
        if (picked.length >= maxN) break;
        if (picked.some((p) => p.x.r.id === c.x.r.id)) continue;
        const ok = thr > 1 || picked.every((p) => Math.max(setJac(c.ing, p.ing), setJac(c.tok, p.tok)) < thr);
        if (ok) picked.push(c);
      }
      last = picked;
      if (picked.length >= maxN) break;
    }
    return last.map((c) => c.x);
  }

  function pickRecipes() {
    const byScore = (a, b) => b.m - a.m || a.extra - b.extra || a.r.time - b.r.time || a.r.title.localeCompare(b.r.title, 'ru');
    const all = DATA.recipes.map((r) => { const x = match(r); x.extra = r.ings.length - x.m; return x; });
    const groups = {};
    for (const cat of COURSES) {
      const pool = all.filter((x) => courseOf(x.r) === cat.id && x.m > 0).sort(byScore);
      groups[cat.id] = pickGroup(pool, 8);
    }
    return groups;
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
      <p class="lead">Отметьте продукты (можно даже один) — покажем супы, вторые блюда, салаты и закуски: в каждой категории до 8 разных блюд. Знаком + отметим, что нужно докупить.</p>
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

  function remCard(x, leftSize) {
    const missingNames = x.r.ings.filter((i) => !sel.has(i.id) && !leftSetGlobal.has(i.id)).map((i) => i.name);
    return `<a class="rem" href="#/recipe/${x.r.id}">
      <img src="${x.r.img}" alt="" loading="lazy">
      <b>${esc(x.r.title)}</b>
      <small>${x.r.time} мин · <span class="ok">${x.cov} из ${leftSize} ${plural(leftSize, 'остатка', 'остатков', 'остатков')}</span></small>
      ${missingNames.length ? `<small>+ ${esc(missingNames.slice(0, 3).join(', + '))}${missingNames.length > 3 ? '…' : ''}</small>` : ''}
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
    const groups = pickRecipes();
    const single = sel.size === 1;
    const singleName = single ? [...sel].map((id) => { for (const c of DATA.products) for (const p of c.items) if (p.id === id) return p.name; return id; })[0] : '';
    const shown = COURSES.reduce((n, c) => n + groups[c.id].length, 0);

    let html = `<div class="toprow"><a class="back" href="#/" title="Изменить продукты">←</a><span class="pill">${nProducts(sel.size)} · ${shown} ${plural(shown, 'блюдо', 'блюда', 'блюд')}</span></div>
      <div class="kicker">Подбор</div>
      <h1>Вот что можно приготовить</h1>
      <p class="sub">${single ? `Выбран продукт «${esc(singleName)}». ` : ''}Блюда разбиты по категориям; внутри каждой — максимально непохожие друг на друга. Знак <b>+</b> — то, что нужно докупить.</p>`;

    for (const c of COURSES) {
      const items = groups[c.id];
      if (!items.length) {
        html += `<div class="remhead">${c.emoji} ${c.title} <small>0</small></div>
          <p class="lead" style="margin:0 0 6px">В этой категории блюд из выбранных продуктов не нашлось.</p>`;
        continue;
      }
      html += `<div class="remhead">${c.emoji} ${c.title} <small>${items.length} ${plural(items.length, 'блюдо', 'блюда', 'блюд')}</small></div>`;
      for (const x of items) {
        const miss = x.missing.map((i) => i.name);
        html += `<a class="rcard" href="#/recipe/${x.r.id}">
        <img src="${x.r.img}" alt="" loading="lazy">
        <div class="rinfo">
          <div class="rname">${esc(x.r.title)}</div>
          <div class="rmeta">${x.r.time} мин · ${x.r.serv} ${plural(x.r.serv, 'порция', 'порции', 'порций')}${miss.length ? ' · + ' + esc(miss.slice(0, 4).join(', ')) + (miss.length > 4 ? '…' : '') : ''}</div>
        </div>
        <div class="match">${x.m}/${x.total}<small>${x.total === 1 ? 'ваш продукт' : 'ваших продуктов'}</small></div>
      </a>`;
      }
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
        <div class="kicker">${{ soup: 'Суп', main: 'Второе блюдо', salad: 'Салат', snack: 'Закуска' }[courseOf(r)] || 'Рецепт'}</div>
        <h1>${esc(r.title)}</h1>
        <div class="dmeta">
          <span class="dtag">⏱ ${r.time} мин</span>
          <span class="dtag">🍽 ${r.serv} ${plural(r.serv, 'порция', 'порции', 'порций')}</span>
          ${hasSel ? `<span class="dtag ok">✓ ${x.m} из ${x.total} ваших продуктов</span>` : ''}
        </div>
        ${hasSel ? `<div class="progress"><i style="width:${Math.min(100, pct)}%"></i></div>` : ''}
        ${hasSel && x.missing.length ? `<div class="note">Докупить (отмечено знаком +): <b>${esc(x.missing.map((i) => i.name).join(', '))}</b></div>` : ''}
        <div class="cols">
          <div class="panel">
            <h2>Ингредиенты</h2>
            <ul class="ing">${r.ings.map((i) => {
              const have = !hasSel || sel.has(i.id);
              return `<li class="${have ? '' : 'miss'}"><span class="mark">${hasSel ? (have ? '✓' : '+') : '•'}</span><span class="em">${i.emoji}</span><span>${esc(i.name)}</span><span class="qty">${esc(i.qty)}</span></li>`;
            }).join('')}</ul>
            <p class="basics">Соль, перец, сахар и вода — по вкусу.${hasSel && x.missing.length ? ' Знак + — продукт можно докупить и приготовить блюдо.' : ''}</p>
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
        <p>Обычные продукты из магазина: молочные, мясо и птица, рыба, мучные изделия, масло, овощи и зелень, фрукты, ягоды, крупы, яйца, консервы, соусы. Соль, перец, сахар и воду считаем всегда имеющимися. Никакой экзотики.</p>
        <h2>2. Подборка по категориям</h2>
        <p>Показываем до 8 блюд в каждой категории: супы, вторые блюда, салаты и закуски. Внутри категории блюда подбираются максимально непохожими — сравниваем состав и название, поэтому один и тот же суп с заменой одного ингредиента в список не попадёт, если есть другие варианты. Сначала идут блюда, где больше ваших продуктов и меньше нужно докупать.</p>
        <h2>3. Можно выбрать даже один продукт</h2>
        <p>Например, только креветки — покажем, что из них приготовить (супы, вторые, салаты, закуски — что найдётся), а знаком <b>+</b> отметим, что нужно докупить.</p>
        <h2>4. Знак «+»</h2>
        <p>В карточке блюда после знака + перечислены продукты, которых нет в вашем списке. На странице рецепта они отмечены + в списке ингредиентов — их можно докупить и приготовить блюдо.</p>
        <h2>Подбор</h2>
        <p>Сначала — блюда, где больше всего ваших продуктов; при равенстве — те, для которых меньше докупать. Порога в 70% нет.</p>
        <h2>Данные</h2>
        <p>В приложении ${DATA.recipes.length} рецептов (супов — ${DATA.recipes.filter((r) => courseOf(r) === 'soup').length}, вторых — ${DATA.recipes.filter((r) => courseOf(r) === 'main').length}, салатов — ${DATA.recipes.filter((r) => courseOf(r) === 'salad').length}, закусок — ${DATA.recipes.filter((r) => courseOf(r) === 'snack').length}) и ${DATA.products.reduce((s, c) => s + c.items.length, 0)} продуктов. Фото блюд и действий — настоящие, из открытых источников в интернете; у каждого шага — подсказка-картинка, как резать, жарить или варить. Всё работает локально, без интернета; выбор продуктов сохраняется в браузере.</p>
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
