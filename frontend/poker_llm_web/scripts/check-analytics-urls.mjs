import assert from 'node:assert/strict'
import { analyticsPath, analyticsReferrer } from '../src/services/analyticsUrls.js'

const origin = 'https://www.205033.xyz'
assert.equal(analyticsPath('/?room=example-invite&mode=hvh#join', origin), '/')
assert.equal(analyticsPath('/room/example-invite?token=example#table', origin), '/room/')
assert.equal(analyticsPath('/about?campaign=example', origin), '/about/')
assert.equal(analyticsPath('/unknown/example?token=example', origin), '/other')
assert.equal(analyticsReferrer(`${origin}/?room=example-invite`, origin), origin + '/')
assert.equal(analyticsReferrer(`${origin}/room/example-invite?token=example`, origin), origin + '/room/')
assert.equal(analyticsReferrer('https://example.test/path?room=example-invite#join', origin), 'https://example.test/')
assert.equal(analyticsReferrer('', origin), '')
console.log('Analytics URL checks passed.')
