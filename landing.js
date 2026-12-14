const sections = ['about', 'research', 'experience', 'education', 'publications'];

function followIndexLink() {
  const target = location.hash.slice(1);
  if (target === 'side-projects') {
    document.getElementById('side-projects').open = true;
  } else if (sections.includes(target)) {
    location.replace(`about.html#${target}`);
  }
}

window.addEventListener('hashchange', followIndexLink);
followIndexLink();
