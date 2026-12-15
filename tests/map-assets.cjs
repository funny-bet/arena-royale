const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Both test servers render the current build at a relative, same-origin URL.
module.exports = function serveMap(req,res) {
  const match=/^\/(?:current\/)?assets\/maps\/([a-z_]+\.webp)$/.exec(req.url);
  if (!match) return false;
  const bytes=readFileSync(join(__dirname,'..','assets','maps',match[1]));
  res.writeHead(200,{'Content-Type':'image/webp'});
  res.end(bytes);
  return true;
};
