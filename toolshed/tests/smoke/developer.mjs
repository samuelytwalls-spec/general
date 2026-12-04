// Functional browser checks for developer tools. Each receives a Playwright page already on the tool.
import assert from 'node:assert/strict';
export default {
  async base64(page) {
    await page.fill('textarea[aria-label=Input]', 'hello');
    assert.equal(await page.inputValue('textarea[aria-label=Output]'), 'aGVsbG8=');
  },
};
