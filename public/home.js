// The slider of the photo on the first page.
for (const r of document.querySelectorAll('.ba input')) r.addEventListener('input', () => r.parentElement.style.setProperty('--x', r.value + '%'));
