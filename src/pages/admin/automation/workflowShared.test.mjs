// node --experimental-strip-types --test src/pages/admin/automation/workflowShared.test.mjs  (npm test)
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  ADDABLE,
  addableFor,
  answerOf,
  blankData,
  clampPanelWidth,
  facingHandles,
  facingSide,
  FLOW_AUDIENCES,
  KIND_LOOK,
  linkBranch,
  linksIn,
  newBranchKey,
  nextBranch,
  outputsOf,
  PANEL_DEFAULT,
  PANEL_MIN,
  placeBeside,
  plusLink,
  DEFAULT_RULES,
  rulesOf,
  rulesSummary,
  scheduleEndText,
  startSummary,
  waitChangeLabel,
  waitLabel,
  waitMinutes,
} from './workflowShared.ts'

describe('clampPanelWidth (resizing the side panel)', () => {
  test('keeps a width that fits', () => {
    assert.equal(clampPanelWidth(500, 1600), 500)
  })

  test('never narrower than the minimum', () => {
    assert.equal(clampPanelWidth(100, 1600), PANEL_MIN)
  })

  test('at most 60% of the window, and never over 800 px', () => {
    assert.equal(clampPanelWidth(2000, 1000), 600)
    assert.equal(clampPanelWidth(2000, 3000), 800)
  })

  test('on a small window the minimum still wins', () => {
    assert.equal(clampPanelWidth(500, 400), PANEL_MIN)
  })

  test('nothing saved yet (or junk) gives the default', () => {
    assert.equal(clampPanelWidth(Number('abc'), 1600), PANEL_DEFAULT)
  })

  test('rounds to whole pixels', () => {
    assert.equal(clampPanelWidth(450.6, 1600), 451)
  })
})

const origin = { x: 100, y: 100 }

describe('placeBeside (+ → Add new step)', () => {
  test('puts the new step one card away on the side that was clicked', () => {
    assert.deepEqual(placeBeside(origin, 'right', [origin]), { x: 420, y: 100 })
    assert.deepEqual(placeBeside(origin, 'left', [origin]), { x: -220, y: 100 })
    assert.deepEqual(placeBeside(origin, 'bottom', [origin]), { x: 100, y: 360 })
    assert.deepEqual(placeBeside(origin, 'top', [origin]), { x: 100, y: -160 })
  })

  test('a taken spot on the right or left moves the new step down, so next steps stack in a column', () => {
    const taken = [origin, { x: 420, y: 100 }]
    assert.deepEqual(placeBeside(origin, 'right', taken), { x: 420, y: 360 })
    assert.deepEqual(placeBeside(origin, 'right', [...taken, { x: 420, y: 360 }]), { x: 420, y: 620 })
    assert.deepEqual(placeBeside(origin, 'left', [origin, { x: -220, y: 100 }]), { x: -220, y: 360 })
  })

  test('a taken spot above or below moves the new step right', () => {
    assert.deepEqual(placeBeside(origin, 'bottom', [origin, { x: 100, y: 360 }]), { x: 420, y: 360 })
    assert.deepEqual(placeBeside(origin, 'top', [origin, { x: 100, y: -160 }]), { x: 420, y: -160 })
  })

  test('a card that only nearly covers the spot (dragged a little) still counts as taken', () => {
    assert.deepEqual(placeBeside(origin, 'right', [origin, { x: 440, y: 20 }]), { x: 420, y: 360 })
  })

  test('cards well clear of the spot do not move it', () => {
    assert.deepEqual(placeBeside(origin, 'right', [origin, { x: 800, y: 100 }, { x: 420, y: 500 }]), { x: 420, y: 100 })
  })

  test('the new step never lands on any existing card', () => {
    const taken = [origin, ...Array.from({ length: 10 }, (_, i) => ({ x: 420, y: 100 + i * 260 }))]
    const spot = placeBeside(origin, 'right', taken)
    assert.ok(taken.every((t) => Math.abs(t.x - spot.x) >= 300 || Math.abs(t.y - spot.y) >= 240))
  })
})

describe('facingSide', () => {
  test('picks the side of a card that faces the other card', () => {
    assert.equal(facingSide(origin, { x: 420, y: 100 }), 'right')
    assert.equal(facingSide(origin, { x: -220, y: 100 }), 'left')
    assert.equal(facingSide(origin, { x: 100, y: 360 }), 'bottom')
    assert.equal(facingSide(origin, { x: 100, y: -160 }), 'top')
  })

  test('the axis with the larger distance wins for cards off to a diagonal', () => {
    assert.equal(facingSide(origin, { x: 420, y: 360 }), 'right') // 320 across, 260 down
    assert.equal(facingSide(origin, { x: 420, y: 620 }), 'bottom') // 320 across, 520 down
  })
})

describe('plusLink (the link a + makes leaves the card from that +)', () => {
  const a = { id: 'a', position: origin }

  test('Add new step: the link leaves from the clicked side and meets the new step on its near side', () => {
    for (const [side, position, near] of [
      ['right', { x: 420, y: 100 }, 'left'],
      ['bottom', { x: 100, y: 360 }, 'top'],
      ['top', { x: 100, y: -160 }, 'bottom'],
    ]) {
      assert.deepEqual(plusLink(a, side, { id: 'new', position }), { source: 'a', target: 'new', sourceHandle: side, targetHandle: near })
    }
  })

  test('the left + links the other step into this one, arriving at the left side', () => {
    assert.deepEqual(plusLink(a, 'left', { id: 'new', position: { x: -220, y: 100 } }), {
      source: 'new',
      target: 'a',
      sourceHandle: 'right',
      targetHandle: 'left',
    })
  })

  test('Connect to a step: still leaves from the clicked side, even when the picked step is elsewhere', () => {
    // + on the top, but the picked step sits to the right: the link starts at the top and meets the left of the other card
    assert.deepEqual(plusLink(a, 'top', { id: 'b', position: { x: 600, y: 120 } }), { source: 'a', target: 'b', sourceHandle: 'top', targetHandle: 'left' })
    // + on the bottom, picked step above: starts at the bottom, meets the bottom of the other card
    assert.deepEqual(plusLink(a, 'bottom', { id: 'b', position: { x: 100, y: -400 } }), { source: 'a', target: 'b', sourceHandle: 'bottom', targetHandle: 'bottom' })
  })
})

describe('facingHandles (saved links, which carry no sides)', () => {
  test('a step to the right links right side → left side, as before', () => {
    assert.deepEqual(facingHandles(origin, { x: 420, y: 100 }), { sourceHandle: 'right', targetHandle: 'left' })
  })

  test('a step below links bottom → top', () => {
    assert.deepEqual(facingHandles(origin, { x: 100, y: 360 }), { sourceHandle: 'bottom', targetHandle: 'top' })
  })
})

describe('linksIn (which way the link of a + goes)', () => {
  test('the left + makes the other step lead into this one', () => {
    assert.equal(linksIn('left'), true)
  })

  test('the top, right and bottom + make this step lead into the other one', () => {
    assert.equal(linksIn('right'), false)
    assert.equal(linksIn('top'), false)
    assert.equal(linksIn('bottom'), false)
  })
})

describe('nextBranch (a new link out of a yes / no Split: one branch and Otherwise)', () => {
  const yesNo = ['b1', 'else']
  test('the first link is Branch 1, the second Otherwise', () => {
    assert.equal(nextBranch([], yesNo), 'b1')
    assert.equal(nextBranch(['b1'], yesNo), 'else')
  })
  test('once both are there, another one is Branch 1 again (it can be flipped on the link)', () => {
    assert.equal(nextBranch(['b1', 'else'], yesNo), 'b1')
    assert.equal(nextBranch(['else'], yesNo), 'b1')
  })
})

describe('nextBranch with a step\'s own answers', () => {
  const split = ['b1', 'b3', 'else']
  test('a Split: its branches in order, then Otherwise', () => {
    assert.equal(nextBranch([], split), 'b1')
    assert.equal(nextBranch(['b1'], split), 'b3')
    assert.equal(nextBranch(['b1', 'b3'], split), 'else')
  })
  test('all taken: the first again (picked on the link)', () => {
    assert.equal(nextBranch(['b1', 'b3', 'else'], split), 'b1')
  })
  test('a Wait for stage change: Changed, then No change', () => {
    assert.equal(nextBranch([], ['moved', 'still']), 'moved')
    assert.equal(nextBranch(['moved'], ['moved', 'still']), 'still')
  })
})

describe('linkBranch', () => {
  test('the If / Else answers are gone (now Branch 1 / Otherwise), anything else is no answer', () => {
    assert.equal(linkBranch({ branch: 'yes' }), null)
    assert.equal(linkBranch({ branch: 'no' }), null)
    assert.equal(linkBranch({ branch: 'maybe' }), null)
    assert.equal(linkBranch(undefined), null)
  })
  test('keeps Split and Wait for stage change answers', () => {
    for (const key of ['b1', 'b9', 'b10', 'b20', 'else', 'moved', 'still']) assert.equal(linkBranch({ branch: key }), key)
    for (const key of ['b0', 'b21', 'b01', 'B1', 'otherwise']) assert.equal(linkBranch({ branch: key }), null)
  })
})

describe('outputsOf (the answers a step\'s links follow)', () => {
  test('a new Split: Branch 1 and Otherwise (an if / else)', () => {
    assert.deepEqual(outputsOf(blankData('split')).map((o) => [o.key, o.label]), [['b1', 'Branch 1'], ['else', 'Otherwise']])
  })
  test('Split: its branches in their order, named by place, then Otherwise', () => {
    const d = { ...blankData('split'), branches: [{ key: 'b4', conditions: [], changed: [] }, { key: 'b1', conditions: [], changed: [] }] }
    assert.deepEqual(outputsOf(d).map((o) => [o.key, o.label]), [['b4', 'Branch 1'], ['b1', 'Branch 2'], ['else', 'Otherwise']])
  })
  test('Wait for stage change: Changed and No change', () => {
    assert.deepEqual(outputsOf(blankData('wait_change')).map((o) => o.label), ['Changed', 'No change'])
  })
  test('Start, Send and Wait have none', () => {
    for (const kind of ['start', 'send', 'wait']) assert.deepEqual(outputsOf(blankData(kind)), [])
  })
  test('answerOf names a link\'s answer, or says its branch is gone', () => {
    const outputs = outputsOf(blankData('split'))
    assert.equal(answerOf('b1', outputs).label, 'Branch 1')
    assert.deepEqual(answerOf('b7', outputs), { label: 'Removed branch', tone: 'removed' })
  })
})

describe('newBranchKey (a new Split branch)', () => {
  test('the lowest key not taken', () => {
    assert.equal(newBranchKey([]), 'b1')
    assert.equal(newBranchKey([{ key: 'b1' }, { key: 'b3' }]), 'b2')
  })
  test('none once all 20 are taken', () => {
    const all = Array.from({ length: 20 }, (_, i) => ({ key: `b${i + 1}` }))
    assert.equal(newBranchKey(all), null)
  })
})

describe('Split and Wait for stage change', () => {
  test('a new Split has one empty branch', () => {
    assert.deepEqual(blankData('split').branches, [{ key: 'b1', conditions: [], changed: [], sameStage: false, noWork: false }])
  })
  test('a new Wait for stage change gives up after 2 days, counted from the step', () => {
    const d = blankData('wait_change')
    assert.equal(waitMinutes(d), 2 * 1440)
    assert.equal(d.fromStageEntry, false)
    assert.equal(waitChangeLabel(d), 'at most 2 days')
    assert.equal(waitChangeLabel({ ...d, amount: 0 }), 'no time limit')
  })
  test('student and partner workflows offer both; the If / Else is gone', () => {
    for (const audience of ['leads', 'partners']) {
      assert.deepEqual(addableFor(audience), ['split', 'send', 'wait', 'wait_change'])
    }
    assert.ok(addableFor('counsellors').includes('split'))
    assert.ok(!addableFor('counsellors').includes('wait_change'))
    assert.ok(!ADDABLE.includes('condition'))
    assert.ok(!('condition' in KIND_LOOK))
  })
  test('a new workflow is for students or partners (counsellor workflows are not offered for now)', () => {
    assert.deepEqual(FLOW_AUDIENCES, ['leads', 'partners'])
  })
})

describe('blankData (a new step)', () => {
  test('a Start listens to new leads, a Wait waits a day', () => {
    assert.deepEqual(blankData('start').events, ['lead_created'])
    assert.equal(waitMinutes(blankData('wait')), 1440)
  })
  test('the other kinds start empty', () => {
    const send = blankData('send')
    assert.equal(send.sms.template, '')
    assert.deepEqual(blankData('split').conditions, [])
    assert.deepEqual(send.events, [])
  })
})

describe('waitMinutes', () => {
  test('amount × unit, whole amounts only', () => {
    assert.equal(waitMinutes({ amount: 2, unit: 60 }), 120)
    assert.equal(waitMinutes({ amount: 0.2, unit: 1 }), 0)
    assert.equal(waitMinutes({ amount: -3, unit: 1 }), 0)
  })
})

describe('startSummary: Lead details updated', () => {
  test('names the watched fields, or says any field', () => {
    assert.equal(startSummary({ trigger: 'event', events: ['lead_updated'], fields: [], schedule: {} }), 'When: Details updated (any field)')
    assert.equal(
      startSummary({ trigger: 'event', events: ['lead_updated'], fields: ['mobile', 'customFields.course'], schedule: {} }),
      'When: Details updated (Mobile, course)',
    )
  })
  test('a new Start watches no field yet', () => {
    assert.deepEqual(blankData('start').fields, [])
  })
})

describe('startSummary (the Start card in a line)', () => {
  const at = new Date(2026, 11, 16, 10, 0).toISOString()
  test('lead events, in a fixed order', () => {
    assert.equal(startSummary({ trigger: 'event', events: ['stage_changed', 'lead_created'], schedule: {} }), 'When: New lead · Stage change')
    assert.equal(startSummary({ trigger: 'event', events: [], schedule: {} }), 'When: pick an event')
  })
  test('a schedule and Run now bring every live lead in', () => {
    assert.equal(startSummary({ trigger: 'schedule', events: [], schedule: { recurrence: 'daily', at, weekdays: [] } }), 'Every day at 10:00: every live lead')
    assert.equal(startSummary({ trigger: 'schedule', events: [], schedule: { recurrence: 'weekly', at, weekdays: [0, 4] } }), 'Every Mon, Fri at 10:00: every live lead')
    assert.equal(startSummary({ trigger: 'schedule', events: [], schedule: { recurrence: 'daily', at: null, weekdays: [] } }), 'On a schedule: pick the time')
    assert.match(startSummary({ trigger: 'manual', events: [], schedule: {} }), /Run now/)
  })
})

test('a Start of each audience listens to its own first event and names its own people', () => {
  assert.deepEqual(blankData('start', 'partners').events, ['partner_created'])
  assert.deepEqual(blankData('start', 'counsellors').events, ['lead_assigned'])
  assert.deepEqual(blankData('send', 'counsellors').notification, { title: '', text: '' })
  const manual = { ...blankData('start'), trigger: 'manual' }
  assert.equal(startSummary(manual, 'counsellors'), 'When you press Run now: every live counsellor')
  assert.equal(startSummary({ ...blankData('start'), events: ['lead_assigned'] }, 'counsellors'), 'When: A lead is assigned to them')
  // an event of another audience is not shown
  assert.equal(startSummary({ ...blankData('start'), events: ['partner_created'] }, 'leads'), 'When: pick an event')
})

describe('the scheduler (schedule end, wait until a time, rules)', () => {
  test('a repeating schedule says when it ends', () => {
    const daily = { recurrence: 'daily', at: null, weekdays: [] }
    assert.equal(scheduleEndText({ ...daily, ends: 'never' }), '')
    assert.equal(scheduleEndText({ ...daily, ends: 'after', endAfter: 5 }), ' · 5 runs')
    assert.equal(scheduleEndText({ ...daily, ends: 'after', endAfter: 1 }), ' · 1 run')
    assert.equal(scheduleEndText({ ...daily, ends: 'on', endOn: '2027-01-31' }), ' · until 31 Jan 2027')
    assert.equal(scheduleEndText({ ...daily, recurrence: 'once', ends: 'after', endAfter: 5 }), '')
    const at = new Date(2026, 11, 17, 11, 0).toISOString()
    assert.equal(
      startSummary({ trigger: 'schedule', events: [], schedule: { ...daily, at, ends: 'after', endAfter: 3 } }),
      'Every day at 11:00 · 3 runs: every live lead',
    )
  })

  test('a Wait for a while, or some days then at a time of day', () => {
    assert.equal(waitLabel({ amount: 1, unit: 1440, atTime: '' }), '1 day')
    assert.equal(waitLabel({ amount: 0, unit: 60, atTime: '' }), '')
    assert.equal(waitLabel({ amount: 2, unit: 1440, atTime: '11:00' }), '2 days, then at 11:00')
    assert.equal(waitLabel({ amount: 1, unit: 1440, atTime: '09:30' }), '1 day, then at 09:30')
    assert.match(waitLabel({ amount: 0, unit: 1440, atTime: '18:00' }), /^Until 18:00/)
    assert.equal(blankData('wait').atTime, '')
  })

  test('rules: defaults fill what an older workflow lacks, the summary names what was set', () => {
    assert.deepEqual(rulesOf(null), DEFAULT_RULES)
    assert.deepEqual(rulesOf({ gapHours: 0 }).window, DEFAULT_RULES.window)
    assert.deepEqual(rulesSummary(DEFAULT_RULES), [])
    const set = rulesOf({
      window: { enabled: true, from: '10:00', to: '20:00', days: [0, 1, 2, 3, 4, 5] },
      outside: 'skip',
      activeFrom: '2026-12-15',
      repeat: 'once',
      dailyLimit: 3,
      gapHours: 48,
      stopIf: ['won', 'opted_out'],
    })
    assert.deepEqual(rulesSummary(set), [
      'Sends 10:00–20:00, Mon, Tue, Wed, Thu, Fri, Sat (else skipped)',
      'Active from 15 Dec 2026',
      'Each one comes in only once',
      'At most 3 messages a day each',
      'Same step again after 48 h',
      'Stops if: Won, opt-out',
    ])
  })
})
