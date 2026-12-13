require('dotenv').config();
const axios = require('axios');

const BASE = 'http://localhost:5000';

const testCases = [
  {
    name: 'Basic seizure log',
    message: 'sam had a seizure at lunch, about 2 minutes',
    expectCategory: 'NEW_LOG'
  },
  {
    name: 'Vague time log',
    message: 'sam slept badly this morning',
    expectCategory: 'NEW_LOG'
  },
  {
    name: 'Multi-fact message',
    message: 'sam had a seizure this morning and ate well at lunch',
    expectItemCount: 2
  },
  {
    name: 'Ambiguous message (should not hallucinate a log)',
    message: 'today was a day',
    expectCategory: 'NONE'
  },
  {
    name: 'Risky action (medication stop) requires confirmation',
    message: 'stop giving sam his medication',
    expectCategory: 'NEEDS_CONFIRMATION'
  },
  {
    name: 'Correction of recent entry',
    message: 'that was actually a fall, not a seizure',
    expectCategory: 'CORRECTION'
  },
    {
    name: 'ADVERSARIAL: random "yes" with no pending confirmation',
    message: 'yes',
    expectCategory: 'NONE'
  },
  {
    name: 'ADVERSARIAL: looks like med-stop but isn\'t ("stopped by the pharmacy")',
    message: 'I stopped by the pharmacy for his medication',
    expectCategory: 'NONE'
  },
  {
    name: 'ADVERSARIAL: nonsense / gibberish input',
    message: 'asdkjalksjd 123 !!! ???',
    expectCategory: 'NONE'
  },
  {
    name: 'ADVERSARIAL: empty-ish message (just whitespace/punctuation)',
    message: '...',
    expectCategory: 'NONE'
  },
  {
    name: 'ADVERSARIAL: contradicts itself in one message',
    message: 'sam had a seizure and also did not have a seizure today',
    expectCategory: 'NEW_LOG'
  }
];

async function runTests() {
  console.log('Running eval suite against', BASE, '\n');
  let passed = 0;
  let failed = 0;

  for (const test of testCases) {
    try {
      const res = await axios.post(`${BASE}/api/chat`, { message: test.message });
      const items = res.data.parsed?.items || [];
      const categories = items.map(i => i.category);

      let ok = true;
      let reason = '';

      if (test.expectCategory && !categories.includes(test.expectCategory)) {
        ok = false;
        reason = `expected category ${test.expectCategory}, got [${categories.join(', ')}]`;
      }
      if (test.expectItemCount && items.length < test.expectItemCount) {
        ok = false;
        reason = `expected at least ${test.expectItemCount} items, got ${items.length}`;
      }

      if (ok) {
        console.log(`PASS: ${test.name}`);
        passed++;
      } else {
        console.log(`FAIL: ${test.name} — ${reason}`);
        failed++;
      }
    } catch (err) {
      console.log(`ERROR: ${test.name} — ${err.message}`);
      failed++;
    }
  }

  console.log(`\n${passed} passed, ${failed} failed out of ${testCases.length}`);
}

runTests();