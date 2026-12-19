function evaluateEligibility(student, drive) {
  const reasons = [];

  if (!student.placementEligibility) {
    reasons.push('Marked ineligible by TPO / opted out');
  }

  if (student.studentStatus === 'ARCHIVED' || student.isArchived) {
    reasons.push('Student profile is archived');
  }

  if (drive.graduationYear && Number(student.graduationYear) !== Number(drive.graduationYear)) {
    reasons.push(`Graduation year ${student.graduationYear} does not match ${drive.graduationYear}`);
  }

  const eligibleDeptIds = (drive.eligibleDepartments || []).map((ed) => ed.departmentId || ed.id);
  if (eligibleDeptIds.length > 0 && !eligibleDeptIds.includes(student.departmentId)) {
    reasons.push('Department not included in eligible departments');
  }

  if (Number(student.cgpa) < Number(drive.minCgpa)) {
    reasons.push(`CGPA ${Number(student.cgpa).toFixed(2)} is below required ${Number(drive.minCgpa).toFixed(2)}`);
  }

  if (Number(student.activeBacklogs) > Number(drive.maxActiveBacklogs)) {
    reasons.push(`Active backlogs (${student.activeBacklogs}) exceed max allowed (${drive.maxActiveBacklogs})`);
  }

  return {
    isEligible: reasons.length === 0,
    reasons,
  };
}

module.exports = { evaluateEligibility };
