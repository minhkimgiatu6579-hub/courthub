const express = require('express');
const mongoose = require('mongoose');
const Branch = require('../models/Branch');
const Court = require('../models/Court');

const router = express.Router();

router.get('/courts', async (req, res) => {
  try {
    const { branch = '', sport = '', q = '' } = req.query;
    const branches = await Branch.find().sort({ name: 1 }).lean();

    const filter = { status: 'active' };

    if (branch && mongoose.Types.ObjectId.isValid(branch)) {
      filter.branch = branch;
    }

    if (sport) {
      filter.sport = sport.trim().toLowerCase();
    }

    if (q && q.trim()) {
      filter.name = { $regex: q.trim(), $options: 'i' };
    }

    const courts = await Court.find(filter)
      .populate('branch')
      .sort({ name: 1 })
      .lean();

    res.render('courts/index', {
      title: 'Danh sách sân',
      branches,
      courts,
      filters: {
        branch,
        sport: sport.trim().toLowerCase(),
        q: q.trim(),
      },
    });
  } catch (err) {
    res.status(500).send('Lỗi tải danh sách sân: ' + err.message);
  }
});

router.get('/courts/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).send('Không tìm thấy sân.');
    }

    const court = await Court.findById(id).populate('branch').lean();
    if (!court) {
      return res.status(404).send('Không tìm thấy sân.');
    }

    res.render('courts/show', {
      title: court.name,
      court,
    });
  } catch (err) {
    res.status(500).send('Lỗi tải chi tiết sân: ' + err.message);
  }
});

module.exports = router;