/**
 * Redirect require('mongoose') / mongoose-paginate-v2 to Firestore ODM.
 * Must be loaded before any model or route imports.
 */
const Module = require('module');
const path = require('path');

const mongoosePath = path.join(__dirname, 'mongoose.js');
const originalRequire = Module.prototype.require;

Module.prototype.require = function patchedRequire(id) {
  if (id === 'mongoose') {
    return originalRequire.call(this, mongoosePath);
  }
  if (id === 'mongoose-paginate-v2') {
    return function firestorePaginatePlugin() {
      // Model.paginate is built into the Firestore ODM.
    };
  }
  return originalRequire.apply(this, arguments);
};

module.exports = originalRequire.call(module, mongoosePath);
