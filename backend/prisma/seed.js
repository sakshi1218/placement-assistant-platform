require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Rohan', 'Siddharth', 'Karan', 'Pranav', 'Nikhil', 'Rahul', 'Amit', 'Priya', 'Sneha', 'Ananya', 'Divya', 'Pooja', 'Riya', 'Tanvi', 'Neha', 'Shreya', 'Sakshi'];
const LAST = ['Patil', 'Sharma', 'Kulkarni', 'Joshi', 'Deshmukh', 'Verma', 'Nair', 'Gupta', 'Reddy', 'Shah', 'Mehta', 'Iyer', 'Chavan', 'Pawar', 'Bhat', 'Agarwal'];
const SKILLS = ['Java, Spring Boot, SQL', 'JavaScript, Node.js, React, SQL', 'Python, Pandas, ML, SQL', 'C++, DSA, DBMS, OS'];
const rand = (n) => { const x = Math.sin(n * 9973) * 10000; return x - Math.floor(x); };

async function main() {
  console.log('Seeding PlacementHub (TPO + Administration)...');
  for (const m of ['auditLog', 'emailCampaign', 'offer', 'roundResult', 'application', 'driveRound', 'driveEligibleDepartment', 'placementDrive', 'student', 'user', 'department', 'company', 'college']) {
    await prisma[m].deleteMany();
  }

  // 1. Colleges & Departments
  const abcit = await prisma.college.create({ data: { name: 'ABC Institute of Technology', code: 'ABCIT', city: 'Pune', state: 'Maharashtra', email: 'placement@abcit.edu' } });
  const xyzce = await prisma.college.create({ data: { name: 'XYZ College of Engineering', code: 'XYZCE', city: 'Mumbai', state: 'Maharashtra', email: 'tpo@xyzce.edu' } });
  const nics = await prisma.college.create({ data: { name: 'National Institute of Computer Studies', code: 'NICS', city: 'Bengaluru', state: 'Karnataka', email: 'careers@nics.edu' } });

  const depts = {};
  for (const [col, code, name, hodName] of [
    [abcit, 'CSE', 'Computer Engineering', 'Dr. S. Kulkarni'],
    [abcit, 'IT', 'Information Technology', 'Dr. R. Deshmukh'],
    [abcit, 'AIDS', 'AI & Data Science', 'Dr. M. Joshi'],
    [abcit, 'MECH', 'Mechanical Engineering', 'Dr. V. Pawar'],
    [xyzce, 'CSE', 'Computer Science & Engg', 'Dr. A. Mehta'],
    [xyzce, 'IT', 'Information Technology', 'Dr. P. Nair'],
    [xyzce, 'ENTC', 'Electronics & Telecom', 'Dr. K. Verma'],
    [nics, 'MCA', 'Master of Computer Apps', 'Dr. N. Bhat'],
    [nics, 'CS', 'Computer Science', 'Dr. T. Reddy'],
  ]) {
    depts[`${col.code}_${code}`] = await prisma.department.create({ data: { collegeId: col.id, code, name, hodName } });
  }

  // 2. Strictly 2 Role Types: ADMINISTRATION & TPO
  const [passAdmin, passTpo] = [await bcrypt.hash('Admin@123', 10), await bcrypt.hash('Tpo@123', 10)];
  await prisma.user.create({ data: { email: 'admin@placementassistant.edu', passwordHash: passAdmin, firstName: 'Central', lastName: 'Administration', role: 'ADMINISTRATION', phone: '9800000001' } });
  await prisma.user.create({ data: { email: 'admin@abcit.edu', passwordHash: passAdmin, firstName: 'Rajesh', lastName: 'Kulkarni', role: 'ADMINISTRATION', collegeId: abcit.id, phone: '9800000002' } });
  const abcitTpo = await prisma.user.create({ data: { email: 'tpo@abcit.edu', passwordHash: passTpo, firstName: 'Anjali', lastName: 'Deshpande', role: 'TPO', collegeId: abcit.id, phone: '9800000003' } });
  const xyzTpo = await prisma.user.create({ data: { email: 'tpo@xyzce.edu', passwordHash: passTpo, firstName: 'Nitin', lastName: 'Sawant', role: 'TPO', collegeId: xyzce.id, phone: '9800000007' } });
  const nicsTpo = await prisma.user.create({ data: { email: 'tpo@nics.edu', passwordHash: passTpo, firstName: 'Deepa', lastName: 'Menon', role: 'TPO', collegeId: nics.id, phone: '9800000008' } });

  // 3. Companies (15)
  const companies = {};
  for (const [name, industry, location, hrName] of [
    ['TCS', 'IT Services', 'Pune / Mumbai', 'Sandeep Rao'],
    ['Infosys', 'IT Services', 'Bengaluru / Pune', 'Meenakshi Iyer'],
    ['Wipro', 'IT Consulting', 'Bengaluru', 'Arjun Nair'],
    ['Accenture', 'Consulting & Tech', 'Mumbai / Pune', 'Kavita Sharma'],
    ['Capgemini', 'Consulting & IT', 'Pune / Noida', 'Rakesh Tiwari'],
    ['Cognizant', 'IT Services', 'Chennai / Pune', 'Divya Menon'],
    ['Persistent Systems', 'Product Engineering', 'Pune', 'Prasad Kulkarni'],
    ['Tech Mahindra', 'IT & Telecom', 'Pune / Hyderabad', 'Neha Verma'],
    ['LTIMindtree', 'Digital & Cloud', 'Mumbai / Pune', 'Rohan Joshi'],
    ['Zoho', 'SaaS Product', 'Chennai', 'Karthik S'],
    ['Oracle', 'Enterprise Software', 'Bengaluru', 'Priyanka Das'],
    ['Deloitte', 'Advisory & Cloud', 'Hyderabad', 'Shreya Kapoor'],
    ['Hexaware', 'IT Services', 'Mumbai / Pune', 'Amit Khanna'],
    ['KPIT Technologies', 'Automotive Software', 'Pune', 'Sonali Gokhale'],
    ['Quantiphi', 'AI & Data Analytics', 'Mumbai', 'Vivek Hegde'],
  ]) {
    companies[name] = await prisma.company.create({
      data: { name, industry, location, hrName, hrEmail: `careers@${name.toLowerCase().replace(/\s+/g, '')}-demo.com` },
    });
  }

  // 4. Students (212 records across 3 colleges & 2026/2027)
  const students = [];
  let idx = 1;
  for (const [col, dept, year, count] of [
    [abcit, depts.ABCIT_CSE, 2026, 32], [abcit, depts.ABCIT_IT, 2026, 24], [abcit, depts.ABCIT_AIDS, 2026, 20],
    [abcit, depts.ABCIT_MECH, 2026, 16], [abcit, depts.ABCIT_CSE, 2027, 18], [abcit, depts.ABCIT_IT, 2027, 14],
    [xyzce, depts.XYZCE_CSE, 2026, 22], [xyzce, depts.XYZCE_IT, 2026, 18], [xyzce, depts.XYZCE_ENTC, 2026, 16],
    [nics, depts.NICS_MCA, 2026, 18], [nics, depts.NICS_CS, 2026, 14],
  ]) {
    for (let i = 1; i <= count; i += 1, idx += 1) {
      const r1 = rand(idx), r2 = rand(idx * 3 + 7);
      const fn = FIRST[(idx + i) % FIRST.length], ln = LAST[(idx * 2 + i) % LAST.length];
      const cgpa = Number((5.8 + r1 * 3.8).toFixed(2));
      const activeBacklogs = cgpa < 6.4 && r2 > 0.45 ? (r2 > 0.75 ? 2 : 1) : 0;
      students.push(await prisma.student.create({
        data: {
          collegeId: col.id, departmentId: dept.id,
          studentId: `${col.code}${year}${String(idx).padStart(3, '0')}`,
          prnNumber: `PRN${year}${dept.code}${String(i).padStart(3, '0')}`,
          firstName: fn, lastName: ln, email: `${fn.toLowerCase()}.${ln.toLowerCase()}.${idx}@${col.code.toLowerCase()}.edu`,
          phone: `98${String(10000000 + idx * 137).slice(0, 8)}`, course: dept.code === 'MCA' ? 'MCA' : 'B.Tech',
          academicBatch: `${year - 4}-${year}`, graduationYear: year,
          tenthPercentage: Number((74 + r2 * 22).toFixed(1)), twelfthPercentage: Number((70 + r1 * 24).toFixed(1)),
          cgpa, activeBacklogs, totalBacklogs: activeBacklogs, skills: SKILLS[idx % SKILLS.length],
          placementEligibility: cgpa >= 6.0 && activeBacklogs <= 1, studentStatus: 'ACTIVE',
        },
      }));
    }
  }

  // 5. Drives, Rounds, Applications & Offers
  const drivePlans = [
    { col: abcit, comp: 'TCS', title: 'TCS Digital Hiring 2026', role: 'Systems Engineer', pkg: '7.0 LPA', ctc: 7, cgpa: 6.5, yr: 2026, depts: [depts.ABCIT_CSE, depts.ABCIT_IT, depts.ABCIT_AIDS], st: 'IN_PROGRESS', rounds: ['Aptitude Test', 'Coding Assessment', 'Technical Interview', 'HR Interview'], total: 34, pass: [24, 17, 11, 8], eval: abcitTpo, offers: true },
    { col: abcit, comp: 'Infosys', title: 'Infosys Specialist 2026', role: 'Specialist Programmer', pkg: '9.5 LPA', ctc: 9.5, cgpa: 7.2, yr: 2026, depts: [depts.ABCIT_CSE, depts.ABCIT_IT, depts.ABCIT_AIDS], st: 'COMPLETED', rounds: ['Coding Challenge', 'Technical Interview', 'Final Selection'], total: 24, pass: [16, 11, 9], eval: abcitTpo, offers: true },
    { col: abcit, comp: 'Persistent Systems', title: 'Persistent Drive 2026', role: 'Software Engineer', pkg: '7.5 LPA', ctc: 7.5, cgpa: 7.0, yr: 2026, depts: [depts.ABCIT_CSE, depts.ABCIT_IT], st: 'IN_PROGRESS', rounds: ['Aptitude & CS', 'Coding Round', 'Technical Panel', 'HR Round'], total: 22, pass: [15, 11, 7, 5], eval: abcitTpo, offers: true },
    { col: abcit, comp: 'Capgemini', title: 'Capgemini Exceller 2026', role: 'Software Analyst', pkg: '5.75 LPA', ctc: 5.75, cgpa: 6.2, yr: 2026, depts: [depts.ABCIT_CSE, depts.ABCIT_IT, depts.ABCIT_AIDS, depts.ABCIT_MECH], st: 'REGISTRATION_OPEN', rounds: ['Pseudocode Test', 'Technical Interview', 'HR Interview'], total: 28, pass: [19, 12, 8], eval: abcitTpo, offers: true },
    { col: abcit, comp: 'KPIT Technologies', title: 'KPIT Core Drive 2026', role: 'Associate Engineer', pkg: '6.0 LPA', ctc: 6, cgpa: 6.3, yr: 2026, depts: [depts.ABCIT_MECH, depts.ABCIT_CSE], st: 'IN_PROGRESS', rounds: ['Core Aptitude', 'Technical Panel', 'HR Selection'], total: 16, pass: [11, 7, 5], eval: abcitTpo, offers: true },
    { col: abcit, comp: 'Zoho', title: 'Zoho Pre-Placement 2027', role: 'Member Technical Staff', pkg: '8.4 LPA', ctc: 8.4, cgpa: 7.0, yr: 2027, depts: [depts.ABCIT_CSE, depts.ABCIT_IT], st: 'IN_PROGRESS', rounds: ['Programming Test', 'App Design Round', 'HR Interview'], total: 16, pass: [10, 6, 4], eval: abcitTpo, offers: false },
    { col: xyzce, comp: 'Accenture', title: 'Accenture ASE 2026', role: 'Associate Software Engg', pkg: '6.5 LPA', ctc: 6.5, cgpa: 6.5, yr: 2026, depts: [depts.XYZCE_CSE, depts.XYZCE_IT, depts.XYZCE_ENTC], st: 'IN_PROGRESS', rounds: ['Cognitive Test', 'Coding Round', 'Final Interview'], total: 22, pass: [15, 10, 7], eval: xyzTpo, offers: true },
    { col: xyzce, comp: 'Cognizant', title: 'Cognizant GenC 2026', role: 'Programmer Analyst', pkg: '6.75 LPA', ctc: 6.75, cgpa: 6.5, yr: 2026, depts: [depts.XYZCE_CSE, depts.XYZCE_IT], st: 'COMPLETED', rounds: ['Skill Assessment', 'Technical + HR'], total: 18, pass: [11, 7], eval: xyzTpo, offers: true },
    { col: nics, comp: 'Oracle', title: 'Oracle Cloud MTS 2026', role: 'Application Developer', pkg: '12.0 LPA', ctc: 12, cgpa: 7.0, yr: 2026, depts: [depts.NICS_MCA, depts.NICS_CS], st: 'IN_PROGRESS', rounds: ['CS & SQL Test', 'Technical Interview', 'Final Panel'], total: 16, pass: [11, 7, 5], eval: nicsTpo, offers: true },
  ];

  for (const p of drivePlans) {
    const comp = companies[p.comp];
    const drive = await prisma.placementDrive.create({
      data: {
        collegeId: p.col.id, companyId: comp.id, driveTitle: p.title, jobRole: p.role, package: p.pkg,
        minCtc: p.ctc, maxCtc: p.ctc, vacancies: p.pass.at(-1) + 2, minCgpa: p.cgpa, graduationYear: p.yr,
        registrationDeadline: new Date(Date.now() + 10 * 86400000), driveDate: new Date(Date.now() + 14 * 86400000), status: p.st,
        eligibleDepartments: { create: p.depts.map((d) => ({ departmentId: d.id })) },
        rounds: { create: p.rounds.map((name, i) => ({ roundNumber: i + 1, roundName: name, roundType: i === 0 ? 'APTITUDE' : i === p.rounds.length - 1 ? 'HR' : 'TECHNICAL' })) },
      },
      include: { rounds: { orderBy: { roundNumber: 'asc' } } },
    });

    const deptSet = new Set(p.depts.map((d) => d.id));
    const cands = students.filter((s) => s.collegeId === p.col.id && s.graduationYear === p.yr && deptSet.has(s.departmentId) && s.cgpa >= p.cgpa && s.activeBacklogs === 0).slice(0, p.total);

    for (let i = 0; i < cands.length; i += 1) {
      const stu = cands[i];
      const app = await prisma.application.create({ data: { collegeId: p.col.id, studentId: stu.id, driveId: drive.id, companyId: comp.id, overallStatus: 'IN_PROGRESS' } });
      let lastRoundId = drive.rounds[0].id, finalStatus = 'IN_PROGRESS';

      for (let r = 0; r < drive.rounds.length; r += 1) {
        const round = drive.rounds[r];
        lastRoundId = round.id;
        if (i < p.pass[r]) {
          await prisma.roundResult.create({ data: { applicationId: app.id, driveRoundId: round.id, resultStatus: 'SELECTED', marksObtained: 72 + (i % 20), remarks: 'Qualified', evaluatedById: p.eval.id, evaluatedAt: new Date() } });
          if (r === drive.rounds.length - 1) finalStatus = 'SELECTED';
        } else if (p.st === 'IN_PROGRESS' && ((r === 0 && i >= cands.length - 2) || (r > 0 && i === p.pass[r]))) {
          const st = r === 0 && i === cands.length - 1 ? 'ABSENT' : 'PENDING';
          await prisma.roundResult.create({ data: { applicationId: app.id, driveRoundId: round.id, resultStatus: st, remarks: st === 'ABSENT' ? 'Absent' : 'Awaiting evaluation' } });
          break;
        } else {
          await prisma.roundResult.create({ data: { applicationId: app.id, driveRoundId: round.id, resultStatus: 'REJECTED', marksObtained: 38 + (i % 10), remarks: 'Below cutoff', evaluatedById: p.eval.id, evaluatedAt: new Date() } });
          finalStatus = 'REJECTED';
          break;
        }
      }

      if (p.offers && finalStatus === 'SELECTED') {
        finalStatus = i % 3 === 0 ? 'OFFER_RECEIVED' : 'OFFER_ACCEPTED';
        await prisma.offer.create({ data: { collegeId: p.col.id, applicationId: app.id, studentId: stu.id, companyId: comp.id, designation: p.role, ctc: p.ctc, jobLocation: comp.location.split('/')[0].trim(), acceptanceStatus: finalStatus === 'OFFER_ACCEPTED' ? 'ACCEPTED' : 'RECEIVED' } });
        if (finalStatus === 'OFFER_ACCEPTED') await prisma.student.update({ where: { id: stu.id }, data: { studentStatus: 'PLACED' } });
      }
      await prisma.application.update({ where: { id: app.id }, data: { currentRoundId: lastRoundId, overallStatus: finalStatus } });
    }
  }

  await prisma.emailCampaign.create({ data: { collegeId: abcit.id, sentById: abcitTpo.id, companyId: companies.Capgemini.id, subject: 'Upcoming Drive: Capgemini Exceller 2026', message: 'Dear {student_name}, Capgemini is visiting campus.', audienceMode: 'ELIGIBLE_FOR_DRIVE', recipientCount: 28, status: 'SENT', deliveryMode: 'LOCAL_OUTBOX' } });
  await prisma.auditLog.create({ data: { collegeId: abcit.id, userId: abcitTpo.id, action: 'SEED_DATA', entityType: 'System', details: 'Initialized ABCIT, XYZCE, and NICS placement data' } });

  console.log('Seed complete:', { colleges: await prisma.college.count(), users: await prisma.user.count(), students: await prisma.student.count(), drives: await prisma.placementDrive.count(), offers: await prisma.offer.count() });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
