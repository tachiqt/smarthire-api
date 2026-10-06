/**
 * Mongoose-compatible ODM backed by Cloud Firestore.
 * Existing models/routes keep using Schema / model / Query APIs.
 */
const crypto = require('crypto');
const { getDb, FieldValue, Timestamp } = require('./firestore');

const MODEL_REGISTRY = new Map();

function generateObjectId() {
  return crypto.randomBytes(12).toString('hex');
}

function isValidObjectId(value) {
  if (value == null) return false;
  const s = String(value);
  // Classic Mongo ObjectId OR Firestore auto-id
  return /^[a-fA-F0-9]{24}$/.test(s) || /^[A-Za-z0-9_-]{8,64}$/.test(s);
}

class ObjectId {
  constructor(id) {
    this.id = id != null ? String(id) : generateObjectId();
  }
  toString() {
    return this.id;
  }
  toHexString() {
    return this.id;
  }
  valueOf() {
    return this.id;
  }
  equals(other) {
    return String(this) === String(other && other.id != null ? other.id : other);
  }
  toJSON() {
    return this.id;
  }
}
ObjectId.isValid = isValidObjectId;

function toPlainId(value) {
  if (value == null) return value;
  if (typeof value === 'object') {
    if (value instanceof ObjectId) return value.id;
    if (value._id != null) return toPlainId(value._id);
    if (value.id != null && (typeof value.id === 'string' || typeof value.id === 'number')) {
      return String(value.id);
    }
  }
  return String(value);
}

function serializeValue(value) {
  if (value == null) return value;
  if (value instanceof ObjectId) return value.id;
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  if (Array.isArray(value)) return value.map(serializeValue);
  if (value instanceof Map) {
    const out = {};
    for (const [k, v] of value.entries()) out[String(k)] = serializeValue(v);
    return out;
  }
  if (typeof value === 'object') {
    // Document instance
    if (typeof value.toObject === 'function' && value._doc) {
      return serializeValue(value.toObject());
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '_doc' || k === '$__' || typeof v === 'function') continue;
      out[k] = serializeValue(v);
    }
    return out;
  }
  return value;
}

/** Firestore write payload — Dates must be Timestamps (not `{}` / plain Date edge cases). */
function serializeForFirestore(value) {
  if (value == null) return value;
  if (value instanceof ObjectId) return value.id;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : Timestamp.fromDate(value);
  }
  if (value instanceof Timestamp) return value;
  if (Array.isArray(value)) return value.map(serializeForFirestore);
  if (value instanceof Map) {
    const out = {};
    for (const [k, v] of value.entries()) out[String(k)] = serializeForFirestore(v);
    return out;
  }
  if (typeof value === 'object') {
    if (typeof value.toObject === 'function' && value._doc) {
      return serializeForFirestore(value.toObject());
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '_doc' || k === '$__' || typeof v === 'function') continue;
      out[k] = serializeForFirestore(v);
    }
    return out;
  }
  return value;
}

function hydrateDates(obj) {
  if (obj == null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj;
  if (obj instanceof Timestamp) return obj.toDate();
  if (typeof obj.toDate === 'function') {
    try {
      return obj.toDate();
    } catch {
      // fall through
    }
  }
  // Firestore / protobuf timestamp plain shapes
  if (
    typeof obj.seconds === 'number' ||
    typeof obj._seconds === 'number'
  ) {
    const seconds = obj.seconds ?? obj._seconds;
    const nanos = obj.nanoseconds ?? obj._nanoseconds ?? 0;
    return new Date(seconds * 1000 + Math.floor(nanos / 1e6));
  }
  if (Array.isArray(obj)) return obj.map(hydrateDates);
  // Empty object is not a meaningful nested document for dates
  if (Object.keys(obj).length === 0) return obj;

  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v instanceof Date) {
      out[k] = v;
    } else if (v && typeof v === 'object' && typeof v.toDate === 'function') {
      try {
        out[k] = v.toDate();
      } catch {
        out[k] = hydrateDates(v);
      }
    } else if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      Object.keys(v).length === 0 &&
      /(date|At|deadline)$/i.test(k)
    ) {
      // Corrupted Date -> {} artifact from earlier ODM bug
      out[k] = null;
    } else if (v && typeof v === 'object') {
      out[k] = hydrateDates(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function matchCondition(doc, query) {
  if (!query || Object.keys(query).length === 0) return true;

  for (const [key, raw] of Object.entries(query)) {
    if (key === '$or') {
      if (!Array.isArray(raw) || !raw.some(q => matchCondition(doc, q))) return false;
      continue;
    }
    if (key === '$and') {
      if (!Array.isArray(raw) || !raw.every(q => matchCondition(doc, q))) return false;
      continue;
    }
    if (key === '$nor') {
      if (!Array.isArray(raw) || raw.some(q => matchCondition(doc, q))) return false;
      continue;
    }

    const value = getPath(doc, key);

    if (
      raw &&
      typeof raw === 'object' &&
      !(raw instanceof Date) &&
      !(raw instanceof ObjectId) &&
      !(raw instanceof RegExp) &&
      !Array.isArray(raw)
    ) {
      const ops = raw;
      if ('$eq' in ops && !looseEqual(value, ops.$eq)) return false;
      if ('$ne' in ops && looseEqual(value, ops.$ne)) return false;
      if ('$gt' in ops && !(compare(value, ops.$gt) > 0)) return false;
      if ('$gte' in ops && !(compare(value, ops.$gte) >= 0)) return false;
      if ('$lt' in ops && !(compare(value, ops.$lt) < 0)) return false;
      if ('$lte' in ops && !(compare(value, ops.$lte) <= 0)) return false;
      if ('$in' in ops) {
        const list = Array.isArray(ops.$in) ? ops.$in : [];
        const hit = list.some(item => looseEqual(value, item));
        const arrayHit =
          Array.isArray(value) &&
          value.some(v => list.some(item => looseEqual(v, item)));
        if (!hit && !arrayHit) return false;
      }
      if ('$nin' in ops) {
        const list = Array.isArray(ops.$nin) ? ops.$nin : [];
        if (list.some(item => looseEqual(value, item))) return false;
      }
      if ('$exists' in ops) {
        const exists = value !== undefined && value !== null;
        if (Boolean(ops.$exists) !== exists) return false;
      }
      if ('$regex' in ops) {
        const flags = ops.$options || '';
        const re = ops.$regex instanceof RegExp ? ops.$regex : new RegExp(ops.$regex, flags);
        if (!re.test(value == null ? '' : String(value))) return false;
      }
      if ('$elemMatch' in ops) {
        if (!Array.isArray(value) || !value.some(item => matchCondition(item, ops.$elemMatch))) return false;
      }
      // Unknown operator object treated as equality on nested (rare)
      const operatorKeys = Object.keys(ops).filter(k => k.startsWith('$'));
      if (operatorKeys.length === 0 && !looseEqual(value, ops)) return false;
      continue;
    }

    if (raw instanceof RegExp) {
      if (!raw.test(value == null ? '' : String(value))) return false;
      continue;
    }

    if (!looseEqual(value, raw)) return false;
  }
  return true;
}

function getPath(obj, path) {
  if (!path) return obj;
  if (path === '_id' || path === 'id') {
    return obj._id != null ? obj._id : obj.id;
  }
  // Mongo-like: dotted paths into arrays map over each element
  // e.g. job.title where job=[{title:'X'}] → ['X']
  return path.split('.').reduce((acc, key) => {
    if (acc == null) return undefined;
    if (Array.isArray(acc)) {
      return acc.map(item => (item == null ? undefined : item[key]));
    }
    return acc[key];
  }, obj);
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function looseEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == b;
  if (a instanceof Date || b instanceof Date) {
    return new Date(a).getTime() === new Date(b).getTime();
  }
  return String(toPlainId(a)) === String(toPlainId(b));
}

function compare(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (a instanceof Date || b instanceof Date) {
    const at = a instanceof Date ? a.getTime() : new Date(a).getTime();
    const bt = b instanceof Date ? b.getTime() : new Date(b).getTime();
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return -1;
    if (Number.isNaN(bt)) return 1;
    return at - bt;
  }
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function applyUpdate(target, update) {
  if (!update || typeof update !== 'object') return target;
  const hasOps = Object.keys(update).some(k => k.startsWith('$'));
  if (!hasOps) {
    Object.assign(target, serializeValue(update));
    return target;
  }
  if (update.$set) {
    for (const [k, v] of Object.entries(update.$set)) setPath(target, k, serializeValue(v));
  }
  if (update.$unset) {
    for (const k of Object.keys(update.$unset)) setPath(target, k, undefined);
  }
  if (update.$inc) {
    for (const [k, v] of Object.entries(update.$inc)) {
      const cur = Number(getPath(target, k) || 0);
      setPath(target, k, cur + Number(v));
    }
  }
  if (update.$push) {
    for (const [k, v] of Object.entries(update.$push)) {
      const arr = getPath(target, k);
      const list = Array.isArray(arr) ? arr : [];
      if (v && typeof v === 'object' && v.$each) list.push(...v.$each.map(serializeValue));
      else list.push(serializeValue(v));
      setPath(target, k, list);
    }
  }
  if (update.$pull) {
    for (const [k, v] of Object.entries(update.$pull)) {
      const arr = getPath(target, k);
      if (!Array.isArray(arr)) continue;
      setPath(
        target,
        k,
        arr.filter(item => !looseEqual(item, v) && !matchCondition(item, typeof v === 'object' ? v : { $eq: v }))
      );
    }
  }
  if (update.$addToSet) {
    for (const [k, v] of Object.entries(update.$addToSet)) {
      const arr = getPath(target, k);
      const list = Array.isArray(arr) ? [...arr] : [];
      const values = v && v.$each ? v.$each : [v];
      values.forEach(item => {
        if (!list.some(existing => looseEqual(existing, item))) list.push(serializeValue(item));
      });
      setPath(target, k, list);
    }
  }
  return target;
}

class Query {
  constructor(Model, filter = {}) {
    this.Model = Model;
    this.filter = filter;
    this._populate = [];
    this._sort = null;
    this._skip = 0;
    this._limit = null;
    this._lean = false;
    this._select = null;
  }

  populate(path, select) {
    if (Array.isArray(path)) {
      path.forEach(p => this.populate(p));
      return this;
    }
    if (path && typeof path === 'object') {
      this._populate.push(path);
      return this;
    }
    this._populate.push({ path, select });
    return this;
  }

  sort(spec) {
    this._sort = spec;
    return this;
  }

  skip(n) {
    this._skip = Number(n) || 0;
    return this;
  }

  limit(n) {
    this._limit = n == null ? null : Number(n);
    return this;
  }

  lean(v = true) {
    this._lean = Boolean(v);
    return this;
  }

  select(fields) {
    this._select = fields;
    return this;
  }

  async exec() {
    const docs = await this.Model._findRaw(this.filter);
    let list = docs;

    if (this._sort) {
      const sortObj =
        typeof this._sort === 'string'
          ? Object.fromEntries(
              this._sort
                .split(/\s+/)
                .filter(Boolean)
                .map(token => (token.startsWith('-') ? [token.slice(1), -1] : [token, 1]))
            )
          : this._sort;
      const entries = Object.entries(sortObj);
      list = [...list].sort((a, b) => {
        for (const [field, dir] of entries) {
          const cmp = compare(getPath(a, field), getPath(b, field));
          if (cmp !== 0) return dir < 0 ? -cmp : cmp;
        }
        return 0;
      });
    }

    if (this._skip) list = list.slice(this._skip);
    if (this._limit != null) list = list.slice(0, this._limit);

    if (this._populate.length) {
      list = await Promise.all(list.map(doc => this.Model._applyPopulate(doc, this._populate)));
    }

    if (this._lean) {
      return list.map(doc => this.Model._toLean(doc, this._select));
    }
    return list.map(doc => this.Model.hydrate(doc));
  }

  then(resolve, reject) {
    return this.exec().then(resolve, reject);
  }

  catch(reject) {
    return this.exec().catch(reject);
  }

  async countDocuments() {
    const docs = await this.Model._findRaw(this.filter);
    return docs.length;
  }
}

function Schema(definition = {}, options = {}) {
  const schema = {
    definition,
    options,
    methods: {},
    statics: {},
    virtuals: {},
    preHooks: { save: [] },
    indexes: [],
    paths: definition,
    tree: definition,
    virtual(name) {
      const virt = {
        getters: [],
        get(fn) {
          this.getters.push(fn);
          return this;
        },
        set() {
          return this;
        }
      };
      this.virtuals[name] = virt;
      return virt;
    },
    pre(event, fn) {
      if (!this.preHooks[event]) this.preHooks[event] = [];
      this.preHooks[event].push(fn);
      return this;
    },
    method(name, fn) {
      this.methods[name] = fn;
      return this;
    },
    static(name, fn) {
      this.statics[name] = fn;
      return this;
    },
    index(fields) {
      this.indexes.push(fields);
      return this;
    },
    plugin(fn, opts) {
      if (typeof fn === 'function') fn(this, opts);
      return this;
    }
  };
  return schema;
}

Schema.Types = {
  ObjectId,
  String,
  Number,
  Date,
  Boolean,
  Mixed: Object,
  Array,
  Buffer,
  Map,
  Decimal128: Number
};

function toCollectionName(modelName) {
  const map = {
    User: 'users',
    Job: 'jobs',
    Application: 'applications',
    Company: 'companies',
    JobCategory: 'jobcategories',
    Document: 'documents',
    Resume: 'resumes',
    PdsExtractedData: 'pdsextracteddatas',
    ApplicantRanking: 'applicantrankings',
    Banner: 'banners',
    BannerTemplate: 'bannertemplates',
    BannerCategory: 'bannercategories',
    BannerTag: 'bannertags',
    Conversation: 'conversations',
    Message: 'messages',
    CareerPath: 'careerpaths',
    CareerGoal: 'careergoals',
    EmailCampaign: 'emailcampaigns',
    Analytics: 'analytics'
  };
  if (map[modelName]) return map[modelName];
  const lower = modelName.toLowerCase();
  return lower.endsWith('s') ? lower : `${lower}s`;
}

function applySchemaDefaults(data, schema) {
  const out = { ...data };
  const definition = schema.definition || {};
  for (const [key, spec] of Object.entries(definition)) {
    if (out[key] !== undefined) continue;
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) continue;
    if (!Object.prototype.hasOwnProperty.call(spec, 'default')) continue;
    const def = spec.default;
    out[key] = typeof def === 'function' ? def() : def;
  }
  return out;
}

function createModel(name, schema) {
  const collectionName = (schema.options && schema.options.collection) || toCollectionName(name);

  class Document {
    constructor(data = {}, isNew = true) {
      const withDefaults = isNew ? applySchemaDefaults(data, schema) : data;
      const plain = hydrateDates({ ...withDefaults });
      if (plain._id != null) plain._id = toPlainId(plain._id);
      if (plain.id == null && plain._id != null) plain.id = plain._id;
      this._doc = plain;
      this.$__ = { isNew, original: { ...plain } };
      Object.assign(this, plain);
      this._id = plain._id;
      Object.defineProperty(this, 'id', {
        get: () => this._id,
        set: v => {
          this._id = v;
          this._doc._id = v;
        },
        enumerable: true,
        configurable: true
      });
    }

    isModified(path) {
      // New documents treat all set fields as modified (matches Mongoose).
      if (this.$__?.isNew) return true;
      if (!path) return true;
      return JSON.stringify(getPath(this.$__.original, path)) !== JSON.stringify(getPath(this, path));
    }

    isNew() {
      return Boolean(this.$__.isNew);
    }

    set(path, value) {
      if (typeof path === 'object') {
        Object.assign(this, path);
        Object.assign(this._doc, path);
        return this;
      }
      this[path] = value;
      setPath(this._doc, path, value);
      return this;
    }

    get(path) {
      return getPath(this, path);
    }

    toObject(opts = {}) {
      const obj = serializeValue({ ...this._doc, ...pickOwnData(this) });
      obj._id = toPlainId(this._id);
      obj.id = obj._id;
      if (opts.virtuals || (schema.options && schema.options.toObject && schema.options.toObject.virtuals)) {
        applyVirtuals(obj, schema, this);
      }
      return obj;
    }

    toJSON(opts) {
      const obj = this.toObject({
        virtuals:
          (schema.options && schema.options.toJSON && schema.options.toJSON.virtuals) ||
          (opts && opts.virtuals)
      });
      return obj;
    }

    async save() {
      // sync enumerable fields back into _doc
      for (const key of Object.keys(this)) {
        if (key.startsWith('$') || key === '_doc') continue;
        if (typeof this[key] === 'function') continue;
        this._doc[key] = this[key];
      }

      for (const hook of schema.preHooks.save || []) {
        await new Promise((resolve, reject) => {
          let settled = false;
          const done = err => {
            if (settled) return;
            settled = true;
            if (err) reject(err);
            else resolve();
          };
          try {
            const result = hook.call(this, done);
            if (result && typeof result.then === 'function') {
              result.then(() => done()).catch(done);
            }
          } catch (err) {
            done(err);
          }
        });
        // Keep instance field changes from hooks (e.g. hashed password) in _doc
        for (const key of Object.keys(this)) {
          if (key.startsWith('$') || key === '_doc') continue;
          if (typeof this[key] === 'function') continue;
          this._doc[key] = this[key];
        }
      }

      const now = new Date();
      if (!this._id) {
        this._id = generateObjectId();
        this._doc._id = this._id;
      }
      if (schema.options.timestamps !== false) {
        if (this.$__.isNew && !this._doc.createdAt) this._doc.createdAt = now;
        this._doc.updatedAt = now;
        this.createdAt = this._doc.createdAt;
        this.updatedAt = this._doc.updatedAt;
      }

      const payload = serializeForFirestore({ ...this._doc });
      delete payload.id;
      payload._id = toPlainId(this._id);

      const ref = getDb().collection(collectionName).doc(String(payload._id));
      await ref.set(payload, { merge: true });
      this.$__.isNew = false;
      const hydrated = hydrateDates({ ...payload });
      this.$__.original = { ...hydrated };
      Object.assign(this, hydrated);
      Object.assign(this._doc, hydrated);
      return this;
    }

    async remove() {
      return Document.deleteOne({ _id: this._id });
    }

    async deleteOne() {
      return this.remove();
    }
  }

  // Attach methods / statics
  Object.assign(Document.prototype, schema.methods);
  Object.assign(Document, schema.statics);

  Document.modelName = name;
  // Native mongoose exposes Model.collection.updateOne; seed scripts use it.
  Document.collection = {
    name: collectionName,
    updateOne: (...args) => Document.updateOne(...args),
    deleteMany: (...args) => Document.deleteMany(...args),
    find: filter => Document.find(filter)
  };
  Document.schema = schema;

  Document.hydrate = function hydrate(data) {
    return new Document({ ...data, _id: toPlainId(data._id || data.id) }, false);
  };

  Document._toLean = function _toLean(data, select) {
    const obj = { ...data, _id: toPlainId(data._id || data.id), id: toPlainId(data._id || data.id) };
    applyVirtuals(obj, schema, obj);
    if (!select) return obj;
    // simplistic select support
    return obj;
  };

  Document._findRaw = async function _findRaw(filter = {}) {
    const snap = await getDb().collection(collectionName).get();
    const all = snap.docs.map(doc => {
      const data = hydrateDates(doc.data() || {});
      const id = doc.id;
      return { ...data, _id: toPlainId(data._id || id), id };
    });
    return all.filter(doc => matchCondition(doc, normalizeFilter(filter)));
  };

  Document._applyPopulate = async function _applyPopulate(doc, populates) {
    const out = { ...doc };
    for (const pop of populates) {
      const path = pop.path;
      if (!path) continue;
      const pathSchema = getPath(schema.definition, path);
      const refName =
        (pathSchema && pathSchema.ref) ||
        (pathSchema && pathSchema[0] && pathSchema[0].ref) ||
        pop.model;
      if (!refName) continue;
      const RefModel = MODEL_REGISTRY.get(refName);
      if (!RefModel) continue;

      const current = getPath(out, path);
      if (Array.isArray(current)) {
        const ids = current.map(toPlainId).filter(Boolean);
        const related = await RefModel._findRaw({ _id: { $in: ids } });
        const map = new Map(related.map(r => [toPlainId(r._id), r]));
        setPath(
          out,
          path,
          ids.map(id => {
            const hit = map.get(String(id));
            return hit ? RefModel.hydrate(hit) : id;
          })
        );
      } else if (current != null) {
        const id = toPlainId(current);
        const related = await RefModel._findRaw({ _id: id });
        if (related[0]) setPath(out, path, RefModel.hydrate(related[0]));
      }

      // nested populate: populate: { path: 'jobId', populate: { path: 'companyId' } }
      if (pop.populate) {
        const nested = Array.isArray(pop.populate) ? pop.populate : [pop.populate];
        const value = getPath(out, path);
        if (Array.isArray(value)) {
          const next = [];
          for (const item of value) {
            if (item && typeof item === 'object' && item._doc) {
              next.push(await RefModel._applyPopulate(item.toObject ? item.toObject() : item._doc, nested).then(d => RefModel.hydrate(d)));
            } else if (item && typeof item === 'object') {
              next.push(RefModel.hydrate(await RefModel._applyPopulate(item, nested)));
            } else next.push(item);
          }
          setPath(out, path, next);
        } else if (value && typeof value === 'object') {
          const plain = value.toObject ? value.toObject() : value._doc || value;
          const populated = await RefModel._applyPopulate(plain, nested);
          setPath(out, path, RefModel.hydrate(populated));
        }
      }
    }
    return out;
  };

  Document.find = function find(filter = {}) {
    return new Query(Document, filter);
  };

  Document.findOne = function findOne(filter = {}) {
    const q = new Query(Document, filter);
    q.limit(1);
    const originalExec = q.exec.bind(q);
    q.exec = async () => {
      const rows = await originalExec();
      return rows[0] || null;
    };
    return q;
  };

  Document.findById = function findById(id) {
    return Document.findOne({ _id: toPlainId(id) });
  };

  function applySelectSpec(doc, selectSpec) {
    if (!doc || selectSpec == null) return doc;
    const tokens = String(selectSpec)
      .split(/\s+/)
      .map(t => t.trim())
      .filter(Boolean);
    if (!tokens.length) return doc;
    const exclude = tokens.filter(t => t.startsWith('-')).map(t => t.slice(1));
    const include = tokens.filter(t => !t.startsWith('-'));
    if (exclude.length) {
      for (const field of exclude) {
        try {
          delete doc[field];
        } catch {
          // ignore
        }
        if (doc._doc) delete doc._doc[field];
      }
      return doc;
    }
    if (include.length) {
      const keep = new Set(['_id', 'id', ...include]);
      const keys = Object.keys(doc._doc || doc);
      for (const key of keys) {
        if (!keep.has(key)) {
          try {
            delete doc[key];
          } catch {
            // ignore
          }
          if (doc._doc) delete doc._doc[key];
        }
      }
    }
    return doc;
  }

  /**
   * Mongoose-compatible: returns a thenable that supports .select() / .populate()
   * chaining (async functions cannot be chained that way).
   */
  Document.findByIdAndUpdate = function findByIdAndUpdate(id, update, options = {}) {
    const state = {
      _select: null,
      _populate: [],
      select(fields) {
        this._select = fields;
        return this;
      },
      populate(path, select) {
        if (Array.isArray(path)) {
          path.forEach(p => this.populate(p));
          return this;
        }
        if (path && typeof path === 'object') {
          this._populate.push(path);
          return this;
        }
        this._populate.push({ path, select });
        return this;
      },
      lean() {
        return this;
      },
      async exec() {
        const doc = await Document.findById(id);
        if (!doc) return null;

        applyUpdate(doc, update);
        applyUpdate(doc._doc, update);

        // Avoid accidental password re-hash when saving an existing user
        // after an unrelated profile update.
        const setsPassword =
          (update && update.password != null) ||
          (update && update.$set && update.$set.password != null);
        if (!setsPassword && doc.$__ && doc.$__.original) {
          doc.$__.original.password = doc.password;
        }

        await doc.save();

        let fresh =
          options.new === false ? doc : await Document.findById(id);
        if (!fresh) return null;

        if (this._populate.length) {
          const plain = fresh.toObject ? fresh.toObject() : fresh._doc || fresh;
          const populated = await Document._applyPopulate(plain, this._populate);
          fresh = Document.hydrate(populated);
        }

        if (this._select) {
          applySelectSpec(fresh, this._select);
        }
        return fresh;
      },
      then(resolve, reject) {
        return this.exec().then(resolve, reject);
      },
      catch(reject) {
        return this.exec().catch(reject);
      }
    };
    return state;
  };

  Document.findByIdAndDelete = async function findByIdAndDelete(id) {
    const doc = await Document.findById(id);
    if (!doc) return null;
    await getDb().collection(collectionName).doc(String(toPlainId(id))).delete();
    return doc;
  };

  Document.findOneAndDelete = async function findOneAndDelete(filter) {
    const doc = await Document.findOne(filter);
    if (!doc) return null;
    await getDb().collection(collectionName).doc(String(doc._id)).delete();
    return doc;
  };

  Document.findOneAndUpdate = function findOneAndUpdate(filter, update, options = {}) {
    const state = {
      _select: null,
      select(fields) {
        this._select = fields;
        return this;
      },
      populate() {
        return this;
      },
      async exec() {
        const doc = await Document.findOne(filter);
        if (!doc) {
          if (options.upsert) {
            const created = new Document({
              ...filter,
              ...((update && update.$set) || update || {})
            });
            await created.save();
            return created;
          }
          return null;
        }
        const q = Document.findByIdAndUpdate(doc._id, update, options);
        if (this._select) q.select(this._select);
        return q.exec();
      },
      then(resolve, reject) {
        return this.exec().then(resolve, reject);
      },
      catch(reject) {
        return this.exec().catch(reject);
      }
    };
    return state;
  };

  Document.create = async function create(data) {
    if (Array.isArray(data)) {
      const out = [];
      for (const item of data) {
        const doc = new Document(item);
        await doc.save();
        out.push(doc);
      }
      return out;
    }
    const doc = new Document(data);
    await doc.save();
    return doc;
  };

  Document.insertMany = async function insertMany(items) {
    return Document.create(items);
  };

  Document.deleteOne = async function deleteOne(filter) {
    const doc = await Document.findOne(filter);
    if (!doc) return { deletedCount: 0 };
    await getDb().collection(collectionName).doc(String(doc._id)).delete();
    return { deletedCount: 1 };
  };

  Document.deleteMany = async function deleteMany(filter = {}) {
    const docs = await Document._findRaw(filter);
    const batchSize = 400;
    for (let i = 0; i < docs.length; i += batchSize) {
      const batch = getDb().batch();
      docs.slice(i, i + batchSize).forEach(d => {
        batch.delete(getDb().collection(collectionName).doc(String(d._id)));
      });
      await batch.commit();
    }
    return { deletedCount: docs.length };
  };

  Document.updateMany = async function updateMany(filter, update) {
    const docs = await Document.find(filter);
    let modified = 0;
    for (const doc of await docs) {
      applyUpdate(doc, update);
      applyUpdate(doc._doc, update);
      await doc.save();
      modified += 1;
    }
    return { acknowledged: true, modifiedCount: modified, matchedCount: modified };
  };

  Document.updateOne = async function updateOne(filter, update) {
    const doc = await Document.findOne(filter);
    if (!doc) return { acknowledged: true, modifiedCount: 0, matchedCount: 0 };
    applyUpdate(doc, update);
    applyUpdate(doc._doc, update);
    await doc.save();
    return { acknowledged: true, modifiedCount: 1, matchedCount: 1 };
  };

  Document.countDocuments = async function countDocuments(filter = {}) {
    const docs = await Document._findRaw(filter);
    return docs.length;
  };

  Document.exists = async function exists(filter) {
    const doc = await Document.findOne(filter).select('_id').lean();
    return doc ? { _id: doc._id } : null;
  };

  Document.distinct = async function distinct(field, filter = {}) {
    const docs = await Document._findRaw(filter);
    return [...new Set(docs.map(d => getPath(d, field)).filter(v => v != null))];
  };

  Document.estimatedDocumentCount = async function estimatedDocumentCount() {
    return Document.countDocuments({});
  };

  Document.aggregate = async function aggregate(pipeline = []) {
    let rows = await Document._findRaw({});
    for (const stage of pipeline) {
      if (stage.$match) {
        rows = rows.filter(r => matchCondition(r, normalizeFilter(stage.$match)));
      } else if (stage.$sort) {
        const entries = Object.entries(stage.$sort);
        rows = [...rows].sort((a, b) => {
          for (const [field, dir] of entries) {
            const cmp = compare(getPath(a, field), getPath(b, field));
            if (cmp !== 0) return dir < 0 ? -cmp : cmp;
          }
          return 0;
        });
      } else if (stage.$skip) {
        rows = rows.slice(stage.$skip);
      } else if (stage.$limit) {
        rows = rows.slice(0, stage.$limit);
      } else if (stage.$project) {
        rows = rows.map(row => projectDoc(row, stage.$project));
      } else if (stage.$group) {
        rows = groupDocs(rows, stage.$group);
      } else if (stage.$lookup) {
        rows = await lookupDocs(rows, stage.$lookup);
      } else if (stage.$unwind) {
        const path = String(stage.$unwind.path || stage.$unwind).replace(/^\$/, '');
        const preserve = stage.$unwind.preserveNullAndEmptyArrays;
        const next = [];
        for (const row of rows) {
          const val = getPath(row, path);
          if (!Array.isArray(val) || val.length === 0) {
            if (preserve) next.push(row);
            continue;
          }
          val.forEach(item => {
            const clone = { ...row };
            setPath(clone, path, item);
            next.push(clone);
          });
        }
        rows = next;
      } else if (stage.$count) {
        rows = [{ [stage.$count]: rows.length }];
      } else if (stage.$addFields || stage.$set) {
        const fields = stage.$addFields || stage.$set;
        rows = rows.map(row => {
          const clone = { ...row };
          for (const [k, v] of Object.entries(fields)) {
            clone[k] = resolveExpr(row, v);
          }
          return clone;
        });
      }
      // Unimplemented stages are skipped with a warning once
      else {
        console.warn(`[firestore-odm] aggregate stage not fully implemented: ${Object.keys(stage)[0]}`);
      }
    }
    return rows;
  };

  Document.paginate = async function paginate(filter = {}, options = {}) {
    const page = Number(options.page) || 1;
    const limit = Number(options.limit) || 10;
    const sort = options.sort || { createdAt: -1 };
    const totalDocs = await Document.countDocuments(filter);
    const q = Document.find(filter).sort(sort).skip((page - 1) * limit).limit(limit);
    if (options.populate) {
      const pops = Array.isArray(options.populate) ? options.populate : [options.populate];
      pops.forEach(p => q.populate(p));
    }
    if (options.lean) q.lean();
    const docs = await q;
    const totalPages = Math.max(1, Math.ceil(totalDocs / limit));
    return {
      docs,
      totalDocs,
      limit,
      page,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
      nextPage: page < totalPages ? page + 1 : null,
      prevPage: page > 1 ? page - 1 : null,
      pagingCounter: (page - 1) * limit + 1
    };
  };

  // Constructor as factory: new Model(data)
  function Model(data) {
    return new Document(data, true);
  }
  Object.setPrototypeOf(Model, Document);
  Object.assign(Model, Document);
  Model.prototype = Document.prototype;

  MODEL_REGISTRY.set(name, Model);
  return Model;
}

function isQueryOperatorObject(value) {
  return (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof ObjectId) &&
    !(value instanceof RegExp) &&
    Object.keys(value).some(k => k.startsWith('$'))
  );
}

function normalizeFilter(filter) {
  if (!filter) return {};
  const out = { ...filter };
  // Only coerce plain ids — never stringify operator objects like { $in: [...] }
  if (out._id != null && !isQueryOperatorObject(out._id)) {
    out._id = toPlainId(out._id);
  }
  if (out.id != null && !isQueryOperatorObject(out.id)) {
    out._id = toPlainId(out.id);
    delete out.id;
  }
  return out;
}

function pickOwnData(doc) {
  const out = {};
  for (const key of Object.keys(doc)) {
    if (key.startsWith('$') || key === '_doc') continue;
    if (typeof doc[key] === 'function') continue;
    out[key] = doc[key];
  }
  return out;
}

function applyVirtuals(obj, schema, ctx) {
  for (const [name, virt] of Object.entries(schema.virtuals || {})) {
    if (!virt.getters || !virt.getters.length) continue;
    try {
      obj[name] = virt.getters[0].call(ctx);
    } catch {
      // ignore virtual errors
    }
  }
}

function projectDoc(row, spec) {
  const out = {};
  const includeId = spec._id !== 0;
  if (includeId) out._id = row._id;
  for (const [k, v] of Object.entries(spec)) {
    if (k === '_id') continue;
    if (v === 0) continue;
    if (v === 1) out[k] = getPath(row, k);
    else out[k] = resolveExpr(row, v);
  }
  return out;
}

function toExprDate(value) {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (value instanceof Timestamp) return value.toDate();
  if (typeof value?.toDate === 'function') {
    try {
      const d = value.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (
    typeof value === 'object' &&
    (typeof value.seconds === 'number' || typeof value._seconds === 'number')
  ) {
    const seconds = value.seconds ?? value._seconds;
    const nanos = value.nanoseconds ?? value._nanoseconds ?? 0;
    return new Date(seconds * 1000 + Math.floor(nanos / 1e6));
  }
  return null;
}

function resolveExpr(row, expr) {
  if (expr == null) return expr;
  if (typeof expr === 'string' && expr.startsWith('$')) {
    return getPath(row, expr.slice(1));
  }
  if (typeof expr !== 'object') return expr;
  if (expr instanceof Date || expr instanceof ObjectId || expr instanceof RegExp) {
    return expr;
  }
  if (Array.isArray(expr)) return expr;

  if ('$size' in expr) {
    const val = resolveExpr(row, expr.$size);
    return Array.isArray(val) ? val.length : 0;
  }
  if ('$toString' in expr) return String(resolveExpr(row, expr.$toString) ?? '');
  if ('$ifNull' in expr) {
    const [a, b] = expr.$ifNull;
    const val = resolveExpr(row, a);
    return val == null ? resolveExpr(row, b) : val;
  }
  if ('$year' in expr) {
    const d = toExprDate(resolveExpr(row, expr.$year));
    return d ? d.getFullYear() : null;
  }
  if ('$month' in expr) {
    const d = toExprDate(resolveExpr(row, expr.$month));
    return d ? d.getMonth() + 1 : null;
  }
  if ('$dayOfMonth' in expr) {
    const d = toExprDate(resolveExpr(row, expr.$dayOfMonth));
    return d ? d.getDate() : null;
  }
  if ('$arrayElemAt' in expr) {
    const [arrExpr, idxExpr] = expr.$arrayElemAt;
    const arr = resolveExpr(row, arrExpr);
    const idx = Number(resolveExpr(row, idxExpr));
    if (!Array.isArray(arr) || Number.isNaN(idx)) return undefined;
    return arr[idx];
  }
  if ('$split' in expr) {
    const [strExpr, delimExpr] = expr.$split;
    const str = resolveExpr(row, strExpr);
    const delim = resolveExpr(row, delimExpr);
    if (str == null) return null;
    return String(str).split(delim == null ? '' : String(delim));
  }
  if ('$cond' in expr) {
    let ifExpr;
    let thenExpr;
    let elseExpr;
    if (Array.isArray(expr.$cond)) {
      [ifExpr, thenExpr, elseExpr] = expr.$cond;
    } else {
      ({ if: ifExpr, then: thenExpr, else: elseExpr } = expr.$cond);
    }
    return resolveExpr(row, ifExpr)
      ? resolveExpr(row, thenExpr)
      : resolveExpr(row, elseExpr);
  }
  if ('$in' in expr) {
    const [valExpr, arrExpr] = expr.$in;
    const val = resolveExpr(row, valExpr);
    let arr = resolveExpr(row, arrExpr);
    if (!Array.isArray(arr) && Array.isArray(arrExpr)) {
      arr = arrExpr.map(item => resolveExpr(row, item));
    }
    if (!Array.isArray(arr)) return false;
    return arr.some(item => looseEqual(val, item));
  }
  if ('$switch' in expr) {
    const { branches, default: def } = expr.$switch;
    for (const branch of branches || []) {
      if (resolveExpr(row, branch.case)) {
        return resolveExpr(row, branch.then);
      }
    }
    return resolveExpr(row, def);
  }
  if ('$lt' in expr) {
    const [a, b] = expr.$lt;
    return compare(resolveExpr(row, a), resolveExpr(row, b)) < 0;
  }
  if ('$lte' in expr) {
    const [a, b] = expr.$lte;
    return compare(resolveExpr(row, a), resolveExpr(row, b)) <= 0;
  }
  if ('$gt' in expr) {
    const [a, b] = expr.$gt;
    return compare(resolveExpr(row, a), resolveExpr(row, b)) > 0;
  }
  if ('$gte' in expr) {
    const [a, b] = expr.$gte;
    return compare(resolveExpr(row, a), resolveExpr(row, b)) >= 0;
  }
  if ('$eq' in expr) {
    const [a, b] = expr.$eq;
    return looseEqual(resolveExpr(row, a), resolveExpr(row, b));
  }
  if ('$ne' in expr) {
    const [a, b] = expr.$ne;
    return !looseEqual(resolveExpr(row, a), resolveExpr(row, b));
  }
  if ('$and' in expr) {
    return (expr.$and || []).every(e => Boolean(resolveExpr(row, e)));
  }
  if ('$or' in expr) {
    return (expr.$or || []).some(e => Boolean(resolveExpr(row, e)));
  }
  if ('$not' in expr) {
    return !resolveExpr(row, expr.$not);
  }

  // Plain object (e.g. group _id: { year: { $year: ... }, month: ... })
  const keys = Object.keys(expr);
  if (keys.length && !keys.some(k => k.startsWith('$'))) {
    const out = {};
    for (const [k, v] of Object.entries(expr)) {
      out[k] = resolveExpr(row, v);
    }
    return out;
  }

  return expr;
}

function groupDocs(rows, groupSpec) {
  const groups = new Map();
  for (const row of rows) {
    const idVal = resolveExpr(row, groupSpec._id);
    const key = JSON.stringify(idVal);
    if (!groups.has(key)) groups.set(key, { _id: idVal, __rows: [] });
    groups.get(key).__rows.push(row);
  }
  const out = [];
  for (const g of groups.values()) {
    const result = { _id: g._id };
    for (const [field, expr] of Object.entries(groupSpec)) {
      if (field === '_id') continue;
      if (expr.$sum != null) {
        if (expr.$sum === 1) result[field] = g.__rows.length;
        else {
          result[field] = g.__rows.reduce((acc, r) => acc + Number(resolveExpr(r, expr.$sum) || 0), 0);
        }
      } else if (expr.$avg != null) {
        const vals = g.__rows.map(r => Number(resolveExpr(r, expr.$avg) || 0));
        result[field] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      } else if (expr.$min != null) {
        const vals = g.__rows.map(r => resolveExpr(r, expr.$min));
        result[field] = vals.reduce((a, b) => (compare(a, b) < 0 ? a : b));
      } else if (expr.$max != null) {
        const vals = g.__rows.map(r => resolveExpr(r, expr.$max));
        result[field] = vals.reduce((a, b) => (compare(a, b) > 0 ? a : b));
      } else if (expr.$push != null) {
        result[field] = g.__rows.map(r => resolveExpr(r, expr.$push));
      } else if (expr.$addToSet != null) {
        const vals = g.__rows.map(r => resolveExpr(r, expr.$addToSet));
        result[field] = [...new Set(vals.map(v => JSON.stringify(v)))].map(s => JSON.parse(s));
      } else if (expr.$first != null) {
        result[field] = resolveExpr(g.__rows[0], expr.$first);
      } else if (expr.$last != null) {
        result[field] = resolveExpr(g.__rows[g.__rows.length - 1], expr.$last);
      }
    }
    out.push(result);
  }
  return out;
}

async function lookupDocs(rows, lookup) {
  const from = lookup.from;
  const modelEntry = [...MODEL_REGISTRY.entries()].find(
    ([, Model]) => Model.collection.name === from || Model.collection.name === `${from}` || Model.modelName.toLowerCase() === from
  );
  let foreignRows = [];
  if (modelEntry) {
    foreignRows = await modelEntry[1]._findRaw({});
  } else {
    const snap = await getDb().collection(from).get();
    foreignRows = snap.docs.map(d => ({ _id: d.id, ...hydrateDates(d.data()) }));
  }
  const localField = lookup.localField;
  const foreignField = lookup.foreignField;
  const as = lookup.as;
  return rows.map(row => {
    const local = getPath(row, localField);
    const matches = foreignRows.filter(f => {
      const foreign = getPath(f, foreignField);
      if (Array.isArray(local)) {
        return local.some(l => looseEqual(foreign, l));
      }
      return looseEqual(foreign, local);
    });
    return { ...row, [as]: matches };
  });
}

function model(name, schema) {
  if (!schema && MODEL_REGISTRY.has(name)) return MODEL_REGISTRY.get(name);
  return createModel(name, schema);
}

function paginatePlugin(schema) {
  // no-op marker; Model always gets paginate()
  schema.options = schema.options || {};
  schema.options.paginate = true;
}

const connection = {
  get readyState() {
    try {
      const { isReady } = require('./firestore');
      return isReady() ? 1 : 0;
    } catch {
      return 0;
    }
  },
  get db() {
    return {
      listCollections: async () => {
        // Firestore has no listCollections on client the same way; return known models
        return [...MODEL_REGISTRY.values()].map(m => ({ name: m.collection.name }));
      }
    };
  },
  on() {},
  async close() {
    return undefined;
  }
};

async function connect(uri, _opts) {
  const { connectFirestore, isReady } = require('./firestore');
  if (!isReady()) {
    await connectFirestore();
  }
  return { connection };
}

const mongoose = {
  Schema,
  model,
  models: new Proxy(
    {},
    {
      get(_, prop) {
        return MODEL_REGISTRY.get(prop);
      }
    }
  ),
  Types: { ObjectId, Mixed: Object },
  connection,
  connect,
  isValidObjectId,
  set() {},
  plugin() {},
  // For code that does mongoose.Types.ObjectId.isValid
};

mongoose.Types.ObjectId = ObjectId;

module.exports = mongoose;
module.exports.mongoose = mongoose;
module.exports.paginatePlugin = paginatePlugin;
module.exports.MODEL_REGISTRY = MODEL_REGISTRY;
// Test / debug hooks for aggregate expression coverage
module.exports.__test = {
  resolveExpr,
  getPath,
  matchCondition,
  normalizeFilter,
  hydrateDates,
  serializeValue,
  serializeForFirestore,
  toExprDate,
  compare,
  toPlainId
};
