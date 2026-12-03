import assert from 'node:assert/strict';

export function validate(rows, inputs, employers) {
  assert(Array.isArray(rows));
  assert.deepEqual(rows.map(r => r.id).sort(), inputs.map(r => r.id).sort(), 'Missing or duplicate profile IDs');
  const exactKeys = (r, keys) => assert.deepEqual(Object.keys(r).sort(), keys.sort());
  for (const r of rows) {
    const p = inputs.find(p => p.id === r.id);
    const evidence = quotes => { assert(Array.isArray(quotes)); for (const q of quotes) assert(typeof q === 'string' && q.length && [p.description,p.affiliation_label].some(s => s?.includes(q)), 'Unsupported evidence for ' + r.id); };
    exactKeys(r, ['id','account_kind','student_status','student_evidence','decision','affiliations','domains','reason']);
    assert(['person','organization','unclear'].includes(r.account_kind));
    assert(['current','incoming','on_leave','former','none','unclear'].includes(r.student_status));
    assert(['student_ineligible','listed_employee','proposed_employer','not_current_employee','non_person','unresolved'].includes(r.decision));
    assert(typeof r.reason === 'string'); evidence(r.student_evidence);
    if (['current','incoming','on_leave'].includes(r.student_status)) assert(r.student_evidence.length);
    if (r.account_kind === 'organization') assert.equal(r.decision, 'non_person');
    else if (['current','incoming'].includes(r.student_status)) assert.equal(r.decision, 'student_ineligible');
    else if (['on_leave','unclear'].includes(r.student_status)) assert.equal(r.decision, 'unresolved');
    if (r.decision === 'student_ineligible') assert(['current','incoming'].includes(r.student_status));
    assert(Array.isArray(r.affiliations)); assert(Array.isArray(r.domains));
    for (const a of r.affiliations) {
      exactKeys(a, ['employer','team','listed_employer_id','relationship','evidence']);
      assert(typeof a.employer === 'string' && a.employer.length); assert(a.team === null || typeof a.team === 'string');
      assert(['current_employee','former_employee','founder','student','other','unclear'].includes(a.relationship));
      assert(a.listed_employer_id === null || employers.some(e => e.id === a.listed_employer_id));
      evidence(a.evidence); assert(a.evidence.length);
    }
    for (const d of r.domains) { exactKeys(d, ['label','evidence']); assert(typeof d.label === 'string' && d.label.length); evidence(d.evidence); assert(d.evidence.length); }
    if (['listed_employee','proposed_employer'].includes(r.decision)) {
      assert.equal(r.account_kind, 'person');
      assert(['none','former'].includes(r.student_status));
      assert(r.affiliations.some(a => !['former_employee','student'].includes(a.relationship)), 'Company suggestion requires a source-grounded non-former, non-student affiliation');
    }
  }
  return rows;
}
