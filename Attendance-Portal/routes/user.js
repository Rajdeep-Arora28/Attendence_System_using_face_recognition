// routes/user.js
require('dotenv').config();
const express = require('express');
const router = express.Router();
const passport = require('passport');
const userModel = require('../models/user');
const imgModel = require('../models/image');
const classModel = require('../models/class');
const User = require('../models/user');
const multer = require('multer');
const MailSender = require('../mail');
const api = require('../api/api');
const fs = require('fs');
const path = require('path');

let totalClasses = 0;
let totalStudents = 0;

// allowed domains config (from .env)
const ALLOWED_DOMAINS = (process.env.ALLOWED_DOMAINS || 'thapar.edu')
  .split(',')
  .map((d) => d.trim().toLowerCase());

// --- Utility functions ---
function isAllowedDomain(email) {
  if (!email) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const domain = parts[1].toLowerCase();
  return ALLOWED_DOMAINS.includes(domain);
}

function generateOTP() {
  const otp = Math.floor(100000 + Math.random() * 900000); // 6-digit
  console.log('Generated OTP:', otp);
  return otp;
}

function calc(id) {
  // count operations are fire-and-forget: update globals asynchronously
  classModel.countDocuments({ owner: id }).then((count) => {
    totalClasses = count;
  }).catch((err) => console.error('calc class count:', err));

  userModel.countDocuments({ who: '1' }).then((count) => {
    totalStudents = count;
  }).catch((err) => console.error('calc student count:', err));
}

// --- Multer setup (image uploads) ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'public', 'assets', 'uploads')),
  filename: (req, file, cb) => cb(null, file.originalname),
});
const upload = multer({ storage });

// --- Routes ---
// Edit user info
router.post('/editUserInfo', async (req, res, next) => {
  try {
    const { name, rollnumber, class: classs, year } = req.body;
    if (!req.user) return res.status(401).redirect('/user/login');

    if (rollnumber !== req.user.rollnumber) {
      const existing = await User.findOne({ rollnumber });
      if (existing) {
        const attendance = await api.studentAttendance(req.user.id);
        return res.render('user/profile', {
          user: req.user,
          attendance,
          msg: 'Roll number already in use.',
        });
      }
    }

    const editedUser = { name, rollnumber, class: classs, year };
    await api.updatestudent(editedUser, req.user.id);
    const string = encodeURIComponent('1');
    return res.redirect('/user/profile/?success=' + string);
  } catch (err) {
    console.error('/editUserInfo error:', err);
    return next(err);
  }
});

// Delete user
router.get('/deleteUser', async (req, res) => {
  try {
    const userID = req.user.id;
    req.logout(() => {});
    await api.removeAllStudent(userID);
    res.redirect('/');
  } catch (err) {
    console.error('/deleteUser error:', err);
    res.redirect('/');
  }
});

// Absent filter (GET)
router.get('/absentFilter', isLoggedIn, (req, res) => {
  res.render('user/absentFilter');
});

// Absent filter (POST)
router.post('/absentFilter', isLoggedIn, async (req, res) => {
  try {
    const reqDate = req.body.date;
    if (!reqDate || reqDate === 'Date') {
      return res.render('user/absentFilter', { message: 'Please select a date' });
    }

    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const d = new Date(reqDate);
    const dayName = days[d.getDay()];

    const months = {
      '01': 'Jan', '02': 'Feb', '03': 'March', '04': 'Apr',
      '05': 'May', '06': 'Jun', '07': 'Jul', '08': 'Aug',
      '09': 'Sept', 10: 'Oct', 11: 'Nov', 12: 'Dec',
    };
    const month = reqDate.slice(0, 2);
    const monthname = months[month];

    const dayPart = reqDate.slice(3, 5);
    const date = dayPart.startsWith('0') ? String(parseInt(dayPart, 10)) : dayPart;

    const query = `${dayName} ${monthname} ${date}`;
    req.session.absentQuery = query;

    const absentees = await api.compare(query);
    absentees.sort(api.dynamicSort('rollnumber'));

    const classes = [];
    for (const absentee of absentees) {
      if (!classes.some((c) => c.name === absentee.class)) classes.push({ name: absentee.class });
    }

    res.render('user/absentees', { absent: absentees, classes });
  } catch (err) {
    console.error('/absentFilter POST error:', err);
    res.render('user/absentFilter', { message: 'An error occurred' });
  }
});

// filter absentees by class
router.get('/absentees/filter/:name', isLoggedIn, async (req, res) => {
  try {
    const query = String(req.session.absentQuery || '');
    const absentees = await api.compare(query);
    const classes = [];
    absentees.sort(api.dynamicSort('rollnumber'));
    for (const absentee of absentees) {
      if (!classes.some((c) => c.name === absentee.class)) classes.push({ name: absentee.class });
    }

    const className = req.params.name;
    req.session.absenteeClassFilter = className;

    if (className === 'all') {
      return res.render('user/absentees', { absent: absentees, classes });
    }

    const filtered = absentees.filter((obj) => obj.class === className);
    res.render('user/absentees', {
      absent: filtered,
      classes,
      filterActive: true,
      activeClassname: className.toString(),
    });
  } catch (err) {
    console.error('/absentees/filter error:', err);
    res.redirect('/user/absentFilter');
  }
});

// download absent XLS
let counterAb = 1;
router.get('/downloadAbsent', isLoggedIn, async (req, res) => {
  try {
    const query = String(req.session.absentQuery || '');
    req.session.counterAb = counterAb;
    const className = req.session.absenteeClassFilter;

    const absentees = await api.compare(query);
    absentees.sort(api.dynamicSort('rollnumber'));

    let filtered = absentees;
    if (className && className !== 'all') {
      filtered = absentees.filter((obj) => obj.class === className);
    }

    await api.downloadXL(filtered, res, req.session.counterAb);
    // build file path
    const filePath = path.join(__dirname, '..', 'XLS_FILES', 'absent', `absent-${query}(${req.session.counterAb}).xlsx`);
    req.session.counterAb = (req.session.counterAb || 1) + 1;
    return res.download(filePath);
  } catch (err) {
    console.error('/downloadAbsent error:', err);
    res.redirect('/user/absentFilter');
  }
});

// download attendance sheet
let counter = 1;
router.get('/download-attendance', isLoggedIn, async (req, res) => {
  try {
    req.session.counter = counter;
    const owner = await api.getOwner(req.user._id);
    const classes = await api.forTeacherClasses(req.user._id);
    await api.createXlAttSheet(classes, res, owner.name, req.session.counter);

    const today = new Date().toDateString();
    req.session.counter = (req.session.counter || 1) + 1;
    const filePath = path.join('.', 'XLS_FILES', 'attendance_sheet', `attendance_sheet - ${today} - ${owner.name}(${req.session.counter}).xlsx`);
    return res.download(filePath, (error) => {
      if (error) console.error('download-attendance error:', error);
    });
  } catch (err) {
    console.error('/download-attendance error:', err);
    res.redirect('/user/dashboard');
  }
});

// Filters (GET + POST)
router.get('/filter', isLoggedIn, (req, res) => res.render('user/filter'));

router.post('/filter', isLoggedIn, async (req, res) => {
  try {
    let { year, batch } = req.body;
    if ((batch === 'Batch' || !batch) && (year === 'Year' || !year)) {
      return res.render('user/filter', { message: 'Please select at least one filter' });
    }

    let query = {};
    if (batch && batch !== 'Batch') query.class = batch;
    if (year && year !== 'Year') query.year = year;

    const users = await userModel.find(query);
    res.render('user/allStudents', { users: users.sort(api.dynamicSort('rollnumber')), filterActive: true });
  } catch (err) {
    console.error('/filter POST error:', err);
    res.redirect('/user/filter');
  }
});

// Defaulter list and related
router.get('/defaulterStudents', isLoggedIn, async (req, res) => {
  try {
    const classes = await api.forTeacherClasses(req.user._id);
    const defaultersList = [];

    for (const cls of classes) {
      for (const a of cls.studentDetails) {
        if (parseFloat(a.percent) < 75) {
          defaultersList.push({
            studentName: a.name,
            studentRollno: a.rollnumber,
            studentEmail: a.email,
            className: cls.name,
            studentCounts: a.counts,
            classCounts: cls.totLec,
            studentPercent: a.percent.toString(),
          });
        }
      }
    }

    res.render('user/defaulterStudents', {
      defaulterStudents: defaultersList.sort(api.dynamicSort('studentRollno')),
      classes,
    });
  } catch (err) {
    console.error('/defaulterStudents error:', err);
    res.redirect('/user/dashboard');
  }
});

// defaulter filter
router.get('/defaulterStudents/filter/:name', isLoggedIn, async (req, res) => {
  try {
    const classes = await api.forTeacherClasses(req.user._id);
    const className = req.params.name;
    const defaultersList = [];

    for (const cls of classes) {
      for (const a of cls.studentDetails) {
        if (parseFloat(a.percent) < 75 && (className === 'all' || cls.name === className)) {
          defaultersList.push({
            studentName: a.name,
            studentRollno: a.rollnumber,
            studentEmail: a.email,
            className: cls.name,
            studentCounts: a.counts,
            classCounts: cls.totLec,
            studentPercent: a.percent.toString(),
          });
        }
      }
    }

    res.render('user/defaulterStudents', {
      defaulterStudents: defaultersList.sort(api.dynamicSort('studentRollno')),
      classes,
      filterActive: className !== 'all',
      activeClassname: className.toString(),
    });
  } catch (err) {
    console.error('/defaulterStudents/filter error:', err);
    res.redirect('/user/defaulterStudents');
  }
});

// send defaulter mails
router.get('/sendDefaulterMail/:name', isLoggedIn, async (req, res) => {
  try {
    const className = req.params.name;
    const classes = await api.forTeacherClasses(req.user._id);
    const defaultersList = [];

    for (const cls of classes) {
      for (const a of cls.studentDetails) {
        if (parseFloat(a.percent) < 75 && (className === 'all' || cls.name === className)) {
          const msg = `<h2>Dear ${a.name},</h2>
            <div style='font-size: 20px'>
              Your attendance in class <strong>${cls.name}</strong> is 
              <span style='font-weight:bold;background-color:tomato;'>${a.percent}%</span> 
              which is below the 75% mark.
            </div>`;

          try {
            const otp_mail = new MailSender(a.email, 'Attendance Warning:', msg);
            await otp_mail.send();
            defaultersList.push({
              studentName: a.name,
              studentRollno: a.rollnumber,
              studentEmail: a.email,
              className: cls.name,
              studentCounts: a.counts,
              classCounts: cls.totLec,
              studentPercent: a.percent.toString(),
              sent: true,
            });
          } catch (mailErr) {
            console.error('sendDefaulterMail -> mailErr:', mailErr);
            defaultersList.push({
              studentName: a.name,
              studentRollno: a.rollnumber,
              studentEmail: a.email,
              className: cls.name,
              studentCounts: a.counts,
              classCounts: cls.totLec,
              studentPercent: a.percent.toString(),
              sent: false,
            });
          }
        }
      }
    }

    res.render('user/defaulterStudents', {
      defaulterStudents: defaultersList.sort(api.dynamicSort('studentRollno')),
      classes,
      filterActive: className !== 'all',
      activeClassname: className.toString(),
    });
  } catch (err) {
    console.error('/sendDefaulterMail error:', err);
    res.redirect('/user/defaulterStudents');
  }
});

// dashboard and many read routes preserved but converted to async style where needed
router.get('/dashboard', isLoggedIn, async (req, res, next) => {
  try {
    if (!req.user) return res.redirect('/user/login');
    if (req.user.who === '1') {
      calc(req.user.id);
      return res.redirect('/classroom/userClasses');
    }

    // teacher dashboard (who === '0')
    calc(req.user.id);
    const classes = await api.forTeacherClasses(req.user._id);
    const all_lectures_conducted = await api.allLecTeacher(req.user._id);

    let totalLectures = 0;
    let totalP = 0;
    let totalC = 0;
    for (const cls of classes) totalLectures += cls.totLec || 0;
    for (const cls of classes) {
      if (cls.totalPercent) {
        totalP += parseInt(cls.totalPercent) / 100;
        totalC++;
      }
    }

    const avgPercent = totalLectures === 0 ? 0 : ((totalP / totalC) * 100).toFixed(2).toString();

    const totClassAttStats = classes.map((cls) => ({
      className: cls.name,
      classAttPer: (cls.totalPercent || 0).toString(),
      classAttLec: cls.totLec,
    }));

    const topAttPerStuPerClass = [];
    for (const cls of classes) {
      if (!cls.studentDetails || cls.studentDetails.length === 0) continue;
      let maxIndex = 0;
      for (let j = 0; j < cls.studentDetails.length; j++) {
        if (parseFloat(cls.studentDetails[j].percent) > parseFloat(cls.studentDetails[maxIndex].percent)) {
          maxIndex = j;
        }
      }
      const b = cls.studentDetails[maxIndex];
      if (b && parseFloat(b.percent) !== 0) {
        topAttPerStuPerClass.push({
          className: cls.name,
          studentName: b.name,
          studentCounts: b.counts,
          classCounts: cls.totLec,
          studentPercent: b.percent.toString(),
        });
      }
    }

    // line and bar data
    const line_data_as_object = {};
    const bar_data_as_object = {};
    for (const lecture of all_lectures_conducted) {
      const time_string = lecture._doc.AttendanceRecord;
      const time_components = time_string.split(' ');
      const year_month = `${time_components[4]}: ${time_components[1]}`;
      line_data_as_object[year_month] = (line_data_as_object[year_month] || 0) + 1;
      if (lecture._doc.data && lecture._doc.data.Name && lecture._doc.data.Name.length === 0) {
        bar_data_as_object[year_month] = (bar_data_as_object[year_month] || 0) + 1;
      }
    }
    let line_x = Object.keys(line_data_as_object).slice(-8);
    let line_y = Object.values(line_data_as_object).slice(-8);
    let bar_x = Object.keys(bar_data_as_object).slice(-8);
    let bar_y = Object.values(bar_data_as_object).slice(-8);

    res.render('dashboard/teacher-dashboard', {
      user: req.user,
      classrooms: classes,
      totClass: totalClasses,
      totStu: totalStudents,
      totLec: totalLectures,
      avgPercent,
      topAttPerStuPerClass,
      totClassAttStats,
      line_x: JSON.stringify(line_x),
      line_y,
      bar_x: JSON.stringify(bar_x),
      bar_y,
    });
  } catch (err) {
    console.error('/dashboard error:', err);
    next(err);
  }
});

// classTotAttendPer
router.get('/classTotAttendPer', isLoggedIn, async (req, res) => {
  try {
    calc(req.user.id);
    const classes = await api.forTeacherClasses(req.user._id);
    const totClassAttStats = classes.map((cls) => ({
      className: cls.name,
      classAttPer: (cls.totalPercent || 0).toString(),
      classAttLec: cls.totLec,
    }));
    res.render('user/classTotAttendPer', { totClassAttStats });
  } catch (err) {
    console.error('/classTotAttendPer error:', err);
    res.redirect('/user/dashboard');
  }
});

// topAttPerStuPerClass
router.get('/topAttPerStuPerClass', isLoggedIn, async (req, res) => {
  try {
    calc(req.user.id);
    const classes = await api.forTeacherClasses(req.user._id);
    const topAttPerStuPerClass = [];

    for (const cls of classes) {
      if (!cls.studentDetails || cls.studentDetails.length === 0) continue;
      let max = 0;
      for (let j = 0; j < cls.studentDetails.length; j++) {
        if (parseFloat(cls.studentDetails[j].percent) > parseFloat(cls.studentDetails[max].percent)) max = j;
      }
      const b = cls.studentDetails[max];
      if (b && parseFloat(b.percent) !== 0) {
        topAttPerStuPerClass.push({
          className: cls.name,
          studentName: b.name,
          studentRollno: b.rollnumber,
          studentEmail: b.email,
          studentCounts: b.counts,
          classCounts: cls.totLec,
          studentPercent: b.percent.toString(),
        });
      }
    }
    res.render('user/topAttPerStuPerClass', {
      topAttPerStuPerClass: topAttPerStuPerClass.sort(api.dynamicSort('studentRollno')),
    });
  } catch (err) {
    console.error('/topAttPerStuPerClass error:', err);
    res.redirect('/user/dashboard');
  }
});

// profile route
router.get('/profile', isLoggedIn, async (req, res) => {
  try {
    if (req.user.who === '1') {
      const success = req.query.success;
      const attendance = await api.studentAttendance(req.user.id);
      return res.render('user/profile', { user: req.user, attendance, success: parseInt(success) });
    } else if (req.user.who === '0') {
      return res.render('user/teacher-profile', { user: req.user });
    }
  } catch (err) {
    console.error('/profile error:', err);
    res.redirect('/user/login');
  }
});

// allStudents
router.get('/allStudents', async (req, res) => {
  try {
    const users = await userModel.find({ who: '1' });
    res.render('user/allStudents', { users: users.sort(api.dynamicSort('rollnumber')) });
  } catch (err) {
    console.error('/allStudents error:', err);
    res.redirect('/user/dashboard');
  }
});

// logout
router.get('/logout', isLoggedIn, (req, res) => {
  req.logout(() => {});
  res.redirect('/');
});

// upload routes
router.get('/upload', isLoggedIn, (req, res) => {
  const messages = req.flash('error');
  res.render('user/upload', { messages, hasErrors: messages.length > 0 });
});

router.post('/upload', upload.single('photo'), async (req, res) => {
  try {
    const data = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'uploads', req.file.filename));
    const base64 = data.toString('base64');
    const image = Buffer.from(base64, 'base64');
    const obj = { user: req.user, img: { data: image, contentType: 'image/png' } };
    const item = await imgModel.create(obj);
    await item.save();
    const attendance = await api.studentAttendance(req.user.id);
    res.render('user/profile', { user: req.user, attendance, success: 1 });
  } catch (err) {
    console.error('/upload error:', err);
    res.redirect('/user/profile');
  }
});

// middleware for routes if not logged in
router.use('/', notLoggedIn, (req, res, next) => next());

// OTP registration step
router.get('/otp/:role', (req, res) => {
  req.session.role = req.params.role;
  const messages = req.flash('error');
  res.render('user/otpRegistration', { messages, hasErrors: messages.length > 0 });
});

router.post('/otp/:role', async (req, res) => {
  try {
    const email = req.body.email;
    if (!isAllowedDomain(email)) {
      // user-facing message referencing required domain(s)
      return res.render('user/otpRegistration', {
        messages: [`Email Domain: @${ALLOWED_DOMAINS.join(', @')} required`],
        hasErrors: true,
      });
    }

    const existing = await userModel.findOne({ email });
    if (existing) {
      return res.render('user/otpRegistration', {
        messages: ['Email already in use! Enter different email id'],
        hasErrors: true,
      });
    }

    // generate and store otp
    const otp = generateOTP();
    req.session.otp = otp;
    req.session.verifiedEmail = email;

    const msg = `<h2>OTP for account verification is</h2><h1 style='font-weight:bold;'>${otp}</h1>`;
    const otp_mail = new MailSender(email, 'OTP for registration', msg);
    await otp_mail.send();

    const messages = req.flash('error');
    res.render('user/otp', { messages, hasErrors: messages.length > 0, verifyEmail: email });
  } catch (err) {
    console.error('/otp POST error:', err);
    res.render('user/otpRegistration', { messages: ['An error occurred while sending OTP'], hasErrors: true });
  }
});

router.post('/verify/:role', (req, res) => {
  const input = { emailInput: req.session.verifiedEmail };
  req.session.filledformdata = input;
  if (String(req.body.otp) === String(req.session.otp)) {
    if (req.session.role === 'student') return res.render('user/register', { filledformdata: input });
    return res.render('user/teacher-register', { filledformdata: input });
  } else {
    return res.render('user/otp', { msg: 'OTP entered is incorrect' });
  }
});

// login routes
router.get('/login', (req, res) => {
  const messages = req.flash('error');
  res.render('user/login', { messages, hasErrors: messages.length > 0 });
});

router.post('/login', passport.authenticate('local-login', {
  failureRedirect: '/user/login',
  failureFlash: true,
}), (req, res) => {
  req.session.user = req.user;
  if (req.session.oldurl) {
    const oldurl = req.session.oldurl;
    req.session.oldurl = null;
    return res.redirect(oldurl);
  }
  res.redirect('/user/dashboard');
});

// registration routes
router.get('/register/:role', (req, res) => {
  const messages = req.flash('error');
  const filledformdata = req.session.filledformdata;
  req.session.filledformdata = undefined;
  res.render('user/register', { messages, hasErrors: messages.length > 0, filledformdata });
});

function check(req, res, next) {
  const input = {
    usernameInput: req.body.name,
    class: req.body.class,
    rollnumber: req.body.rollnumber,
    emailInput: req.body.email,
  };
  req.session.filledformdata = input;
  next();
}

router.post('/register/:role', check, passport.authenticate('local-register', {
  failureRedirect: '/user/register/:role',
  failureFlash: true,
}), (req, res) => {
  req.session.filledformdata = undefined;
  req.session.user = req.user;
  if (req.session.oldurl) {
    const oldurl = req.session.oldurl;
    req.session.oldurl = null;
    return res.redirect(oldurl);
  }
  res.redirect('/user/dashboard');
});

// teacher register
router.get('/teacher-register/:role', (req, res) => {
  const messages = req.flash('error');
  const filledformdata = req.session.filledformdata;
  req.session.filledformdata = undefined;
  res.render('user/teacher-register', { messages, hasErrors: messages.length > 0, filledformdata });
});

router.post('/teacher-register/:role', check, passport.authenticate('local-register', {
  failureRedirect: '/user/teacher-register/:role',
  failureFlash: true,
}), (req, res) => {
  req.session.filledformdata = undefined;
  req.session.user = req.user;
  if (req.session.oldurl) {
    const oldurl = req.session.oldurl;
    req.session.oldurl = null;
    return res.redirect(oldurl);
  }
  res.redirect('/user/dashboard');
});

// exports and middlewares
module.exports = router;

function isLoggedIn(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) return next();
  res.redirect('/user/login');
}

function notLoggedIn(req, res, next) {
  if (!req.isAuthenticated || !req.isAuthenticated()) return next();
  res.redirect('/user/login');
}
