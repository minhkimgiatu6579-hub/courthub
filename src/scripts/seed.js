require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const connectDB = require('../config/db');
const Branch = require('../models/Branch');
const Court = require('../models/Court');
const User = require('../models/User');

const IMAGES = {
  badminton:
    'https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=800&h=600&q=80',
  pickleballIndoor:
    'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=800&h=600&q=80',
  pickleballOutdoor:
    'https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=800&h=600&q=80',
  football:
    'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&w=800&h=600&q=80',
};

const BRANCH_SPECS = [
  {
    code: 'A',
    name: 'Chi nhánh A (Chính)',
    address: '120 Nguyễn Văn Linh, Quận 7, TP. HCM',
    lat: 10.7324,
    lng: 106.7198,
    openHour: 6,
    closeHour: 23,
    courts: [
      { sport: 'badminton', indoor: true, count: 6 },
      { sport: 'pickleball', indoor: true, count: 2 },
    ],
  },
  {
    code: 'B',
    name: 'Chi nhánh B',
    address: '45 Lê Văn Việt, TP. Thủ Đức, TP. HCM',
    lat: 10.8442,
    lng: 106.7796,
    openHour: 6,
    closeHour: 23,
    courts: [
      { sport: 'badminton', indoor: true, count: 3 },
      { sport: 'pickleball', indoor: false, count: 2 },
      { sport: 'football', indoor: false, count: 3 },
    ],
  },
  {
    code: 'C',
    name: 'Chi nhánh C',
    address: '88 Phạm Văn Đồng, Quận Bình Thạnh, TP. HCM',
    lat: 10.8165,
    lng: 106.7097,
    openHour: 6,
    closeHour: 23,
    courts: [
      { sport: 'badminton', indoor: true, count: 3 },
      { sport: 'pickleball', indoor: false, count: 2 },
      { sport: 'football', indoor: false, count: 3 },
    ],
  },
];

function getPricingAndImage(sport, indoor) {
  if (sport === 'badminton') {
    return {
      pricePerHour: 80000,
      peakPrice: 120000,
      image: IMAGES.badminton,
    };
  }
  if (sport === 'pickleball') {
    return {
      pricePerHour: 100000,
      peakPrice: 150000,
      image: indoor ? IMAGES.pickleballIndoor : IMAGES.pickleballOutdoor,
    };
  }
  return {
    pricePerHour: 300000,
    peakPrice: 450000,
    image: IMAGES.football,
  };
}

async function seed() {
  try {
    await connectDB();

    await Court.deleteMany({});
    await Branch.deleteMany({});
    await User.deleteMany({
      email: { $in: ['admin@courthub.vn', 'user@courthub.vn'] },
    });

    const createdCourts = [];

    for (const spec of BRANCH_SPECS) {
      const branch = await Branch.create({
        name: spec.name,
        address: spec.address,
        lat: spec.lat,
        lng: spec.lng,
      });

      let courtIndex = 1;
      for (const group of spec.courts) {
        const { pricePerHour, peakPrice, image } = getPricingAndImage(
          group.sport,
          group.indoor
        );

        for (let i = 0; i < group.count; i += 1) {
          const court = await Court.create({
            name: `${spec.code} - Sân ${courtIndex}`,
            branch: branch._id,
            sport: group.sport,
            indoor: group.indoor,
            pricePerHour,
            peakPrice,
            image,
            openHour: spec.openHour,
            closeHour: spec.closeHour,
            status: 'active',
          });
          createdCourts.push(court);
          courtIndex += 1;
        }
      }
    }

    const adminHash = await bcrypt.hash('Admin@123', 10);
    const userHash = await bcrypt.hash('User@123', 10);

    await User.create([
      {
        name: 'Quản trị CourtHub',
        email: 'admin@courthub.vn',
        passwordHash: adminHash,
        role: 'admin',
        level: 'advanced',
      },
      {
        name: 'Người chơi mẫu',
        email: 'user@courthub.vn',
        passwordHash: userHash,
        role: 'user',
        level: 'intermediate',
      },
    ]);

    console.log(
      `Seed thành công: ${BRANCH_SPECS.length} chi nhánh, ${createdCourts.length} sân, 2 tài khoản mẫu (admin@courthub.vn / user@courthub.vn).`
    );
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('Seed lỗi:', err.message);
    await mongoose.connection.close();
    process.exit(1);
  }
}

seed();