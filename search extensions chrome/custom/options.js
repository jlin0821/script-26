const container = document.getElementById('sites-container');

// Update: Accept an object {url, incognito}
function createRow(siteObj = { url: "", incognito: false }) {
  const div = document.createElement('div');
  div.className = 'site-row';
  div.innerHTML = `
    <input type="text" value="${siteObj.url}" placeholder="https://bing.com/search?q=%s">
    <label><input type="checkbox" class="incognito-check" ${siteObj.incognito ? 'checked' : ''}> Incognito</label>
    <button class="remove-btn">X</button>
  `;
  
  div.querySelector('.remove-btn').onclick = () => div.remove();
  container.appendChild(div);
}

// Load saved sites (Default is now an object)
chrome.storage.sync.get({ 
  customUrls: [{ url: "https://www.google.com/search?q=%s", incognito: false }] 
}, (data) => {
  data.customUrls.forEach(site => createRow(site));
});

document.getElementById('add-site').onclick = () => createRow();

// Save objects instead of strings
document.getElementById('save').onclick = () => {
  const rows = document.querySelectorAll('.site-row');
  const sites = Array.from(rows).map(row => ({
    url: row.querySelector('input[type="text"]').value.trim(),
    incognito: row.querySelector('.incognito-check').checked
  })).filter(s => s.url !== "");
  
  chrome.storage.sync.set({ customUrls: sites }, () => {
    alert('Search engines updated!');
  });
};