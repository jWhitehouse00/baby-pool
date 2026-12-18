// Local preview with made-up bets: node dev/server.js [--born]   then open http://localhost:4321
const http = require('http'), fs = require('fs'), path = require('path');
const g = require('./fake-google')();
const root = path.join(__dirname, '../docs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const iso = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

g.set('Settings', 'Baby nickname', 'Baby Bean');
g.set('Settings', 'Due date', iso(60));
g.set('Settings', 'Prize', 'A signed photo of my baby (signed by my baby)');
[['Grandma Sue', 58, '06:15', 7, 10, 20, 'Girl', 'Not bald', 'Brown', 'Brown', 'Rose, Juniper'],
 ['Uncle Mike', 64, '23:40', 8, 14, 21.5, 'Boy', 'Basically bald', '', 'Blue', ''],
 ['Priya', 60, '14:05', 7, 4, 19.75, 'Girl', 'Not bald', 'Black', 'Brown', ''],
 ['Dan K', 60, '03:33', 6, 15, 19, 'Boy', 'Not bald', 'Blonde', 'Gray', 'Max'],
].forEach(([name, d, time, lb, oz, length, sex, hair, hairColor, eyes, message], i) => {
  const r = JSON.parse(g.post(JSON.stringify({ editKey: 'sample-sample-sample-' + i, name, date: iso(d), time, lb, oz, length, sex, hair, hairColor, eyes, message })));
  if (!r.ok) throw new Error(r.error);
});
if (process.argv.includes('--born')) {
  Object.entries({ Date: iso(59), Time: '4:10 PM', Pounds: '7', Ounces: '6', 'Length (in)': '20', Sex: 'Girl', Hair: 'Not bald', 'Hair color': 'Brown', Eyes: 'Blue' })
    .forEach(([k, v]) => g.set('Results', k, v));
}

http.createServer((req, res) => {
  const [url, query] = req.url.split('?');
  if (url === '/api') {
    let body = '';
    req.on('data', c => { body += c; }).on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.end(req.method === 'POST' ? g.post(body) : g.get(new URLSearchParams(query).get('keys')));
    });
    return;
  }
  const file = path.join(root, url === '/' ? 'index.html' : path.normalize(url));
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', types[path.extname(file)] || 'text/plain');
  // The preview always uses the fake sheet, even once config.js has the real URL.
  res.end(url === '/config.js' ? '' : fs.readFileSync(file));
}).listen(process.env.PORT || 4321, '127.0.0.1', () => console.log('http://localhost:' + (process.env.PORT || 4321)));
