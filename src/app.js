require('dotenv').config();
const express = require('express');
const path = require('path');
const connectDB = require('./config/db');

const app = express();
app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => res.render('index', { title: 'CourtHub' }));

connectDB()
  .then(() => app.listen(process.env.PORT, () =>
    console.log(`Running on http://localhost:${process.env.PORT}`)))
  .catch((err) => {
    console.error('Cannot connect:', err.message);
    process.exit(1);
  });