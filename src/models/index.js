// Nạp tất cả model một lần để Mongoose biết và tạo index khi khởi động.
module.exports = {
  Branch: require('./Branch'),
  Court: require('./Court'),
  User: require('./User'),
  Booking: require('./Booking'),
  Match: require('./Match'),
  Product: require('./Product'),
  Reservation: require('./Reservation'),
  Tournament: require('./Tournament'),
  TeamRegistration: require('./TeamRegistration'),
  Coach: require('./Coach'),
  CoachSession: require('./CoachSession'),
  EmailLog: require('./EmailLog')
};
