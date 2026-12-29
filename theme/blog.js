// 博客仅有的一点脚本：主题切换、全站搜索、分类展开、代码复制、目录高亮
(function () {
  var root = document.documentElement;
  var base = root.getAttribute('data-base') || '';
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };

  // 主题：博客自己的选择优先，否则跟随主站
  var themeBtn = document.getElementById('theme');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = root.dataset.theme === 'light' ? 'dark' : 'light';
      root.dataset.theme = next;
      try { localStorage.setItem('blog_theme', next); } catch (e) {}
    });
  }

  // 搜索：第一次输入时加载全站索引，在当前页直接显示结果
  var q = document.getElementById('q');
  var results = document.getElementById('results');
  var listing = document.getElementById('listing');
  if (q && results && listing) {
    var index = null;
    var loading = null;
    var load = function () {
      if (!loading) {
        loading = fetch(base + '/search.json').then(function (r) { return r.json(); }).then(function (d) { index = d; });
      }
      return loading;
    };
    var icon = function (d) {
      return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
    };
    var ICON_DATE = icon('<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>');
    var ICON_TIME = icon('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>');
    var cardHtml = function (p) {
      var tags = p.tags.slice(0, 4).map(function (t) {
        return '<a href="' + base + '/tag/' + encodeURIComponent(t) + '/">' + esc(t) + '</a>';
      }).join('');
      return '<article class="pcard panel"><h3><a href="' + esc(p.u) + '">' + esc(p.t) + '</a></h3><p>' + esc(p.d) + '</p><footer>' +
        '<a class="chip" style="--tint:' + esc(p.tint) + '" href="' + esc(p.cu) + '">' + esc(p.c) + '</a>' +
        '<span class="hash">' + tags + '</span>' +
        '<span class="when"><span>' + ICON_DATE + '<time>' + esc(p.date) + '</time></span><span>' + ICON_TIME + esc(p.m) + ' 分钟</span></span></footer></article>';
    };
    var run = function () {
      var kw = q.value.trim().toLowerCase();
      if (!kw) { results.hidden = true; listing.hidden = false; return; }
      load().then(function () {
        if (q.value.trim().toLowerCase() !== kw) return;
        var terms = kw.split(/\s+/);
        var hits = index.filter(function (p) {
          var text = (p.t + ' ' + p.d + ' ' + p.c + ' ' + p.tags.join(' ')).toLowerCase();
          return terms.every(function (t) { return text.indexOf(t) > -1; });
        });
        results.innerHTML = hits.length
          ? '<p class="count"><span><b>' + hits.length + '</b>篇搜索结果</span></p><div class="feed">' + hits.slice(0, 50).map(cardHtml).join('') + '</div>'
          : '<p class="quiet panel">没有找到相关文章，换个关键词试试。</p>';
        results.hidden = false;
        listing.hidden = true;
      }).catch(function () {
        results.innerHTML = '<p class="quiet panel">搜索暂时不可用，请稍后再试。</p>';
        results.hidden = false;
      });
    };
    q.addEventListener('input', run);
  }

  // 窄屏下，搜索框旁的按钮展开或收起分类
  var filter = document.getElementById('filter');
  var board = document.getElementById('board');
  if (filter && board) {
    filter.addEventListener('click', function () {
      filter.setAttribute('aria-expanded', String(board.classList.toggle('rail-open')));
    });
  }

  // 代码块复制
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var code = btn.closest('.codebox').querySelector('pre').innerText;
      navigator.clipboard.writeText(code).then(function () {
        btn.textContent = '已复制';
        setTimeout(function () { btn.textContent = '复制'; }, 1500);
      });
    });
  });

  // 目录跟随滚动高亮
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var byId = {};
    tocLinks.forEach(function (a) { byId[decodeURIComponent(a.getAttribute('href').slice(1))] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting || !byId[e.target.id]) return;
        tocLinks.forEach(function (a) { a.classList.remove('on'); });
        byId[e.target.id].classList.add('on');
      });
    }, { rootMargin: '-90px 0px -65% 0px' });
    Object.keys(byId).forEach(function (id) {
      var h = document.getElementById(id);
      if (h) io.observe(h);
    });
  }
})();
