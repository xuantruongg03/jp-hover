// Import a real, pre-downloaded translation pack through the same settings
// form as the user. Never seed answers or intercept translation requests.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function importTranslation(setup, dir = process.env.M2M_DIR) {
  if (!dir) return;
  const files = fs.readdirSync(dir).filter(name => name.startsWith('m2m100_418M-'));
  await setup.locator('#model').selectOption('m2m100');
  await setup.waitForFunction(() => document.querySelector('#status').textContent.includes('Chưa lưu'));
  await setup.locator('#files').setInputFiles(files.map(n => path.resolve(dir, n)));
  await setup.waitForFunction(() => document.querySelector('#status').textContent.includes('Đã lưu'), null, { timeout: 60000 });
};
