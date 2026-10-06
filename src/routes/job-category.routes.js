const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { auth, authorize } = require('../middleware/auth.middleware');
const JobCategory = require('../models/jobCategory.model');
const Job = require('../models/job.model');
const {
  ensureDefaultJobCategories
} = require('../services/jobCategory.bootstrap');

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

function toPlainCategory(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    _id: plain._id || plain.id,
    id: plain._id || plain.id,
    name: plain.name,
    description: plain.description,
    icon: plain.icon,
    color: plain.color,
    isActive: plain.isActive !== false,
    parentCategory: plain.parentCategory || null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt
  };
}

async function countActiveJobsByCategory(categoryIds) {
  const counts = new Map(categoryIds.map(id => [String(id), 0]));
  if (!categoryIds.length) return counts;

  try {
    const jobs = await Job.find({
      status: 'active',
      categoryId: { $in: categoryIds }
    }).select('categoryId');

    for (const job of jobs || []) {
      const key = String(
        job.categoryId?._id || job.categoryId?.id || job.categoryId || ''
      );
      if (!key || !counts.has(key)) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  } catch (error) {
    console.warn('[categories] job count lookup failed:', error.message);
  }

  return counts;
}

// Get all job categories (public)
router.get('/', async (req, res) => {
  try {
    const { isActive, parentCategory } = req.query;

    // Ensure seed defaults exist / clean smoke-test leftovers
    await ensureDefaultJobCategories();

    const query = {};
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (parentCategory) query.parentCategory = parentCategory;

    // Firestore ODM does not support Model.populate(); use find + optional parent resolve.
    let categories = await JobCategory.find(query).sort({ name: 1 });
    if (!Array.isArray(categories)) categories = [];

    const plainCategories = categories
      .map(toPlainCategory)
      .filter(Boolean)
      .filter(category => !/^api-verify-/i.test(String(category.name || '')));
    const categoryIds = plainCategories.map(c => c._id).filter(Boolean);
    const jobCounts = await countActiveJobsByCategory(categoryIds);

    // Resolve parent names without static Model.populate
    const parentIds = [
      ...new Set(
        plainCategories
          .map(c => {
            const parent = c.parentCategory;
            if (!parent) return null;
            if (typeof parent === 'object') return parent._id || parent.id;
            return parent;
          })
          .filter(Boolean)
          .map(String)
      )
    ];

    const parentMap = new Map();
    if (parentIds.length) {
      const parents = await JobCategory.find({ _id: { $in: parentIds } }).select(
        'name'
      );
      for (const parent of parents || []) {
        const id = String(parent._id || parent.id);
        parentMap.set(id, {
          _id: parent._id || parent.id,
          name: parent.name
        });
      }
    }

    const payload = plainCategories.map(category => {
      const parentRaw = category.parentCategory;
      const parentId =
        parentRaw && typeof parentRaw === 'object'
          ? String(parentRaw._id || parentRaw.id || '')
          : parentRaw
            ? String(parentRaw)
            : '';

      return {
        ...category,
        count: jobCounts.get(String(category._id)) || 0,
        parentCategory: parentId ? parentMap.get(parentId) || parentId : null
      };
    });

    res.json(payload);
  } catch (error) {
    console.error('[categories] fetch failed:', error);
    res
      .status(500)
      .json({ message: 'Error fetching job categories', error: error.message });
  }
});

// Get job category by ID (public)
router.get('/:id', async (req, res) => {
  try {
    const category = await JobCategory.findById(req.params.id).populate(
      'parentCategory',
      'name'
    );

    if (!category) {
      return res.status(404).json({ message: 'Job category not found' });
    }

    res.json(toPlainCategory(category));
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching job category', error: error.message });
  }
});

// Create new job category (admin only)
router.post(
  '/',
  [auth, authorize('admin'), body('name').notEmpty().trim(), validate],
  async (req, res) => {
    try {
      const category = new JobCategory(req.body);
      await category.save();
      res.status(201).json(category);
    } catch (error) {
      if (error.code === 11000) {
        return res
          .status(400)
          .json({ message: 'Category name already exists' });
      }
      res
        .status(500)
        .json({ message: 'Error creating job category', error: error.message });
    }
  }
);

// Update job category (admin only)
router.put('/:id', [auth, authorize('admin'), validate], async (req, res) => {
  try {
    const category = await JobCategory.findById(req.params.id);

    if (!category) {
      return res.status(404).json({ message: 'Job category not found' });
    }

    Object.assign(category, req.body);
    await category.save();

    res.json(category);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'Category name already exists' });
    }
    res
      .status(500)
      .json({ message: 'Error updating job category', error: error.message });
  }
});

// Delete job category (admin only)
router.delete('/:id', [auth, authorize('admin')], async (req, res) => {
  try {
    const category = await JobCategory.findById(req.params.id);

    if (!category) {
      return res.status(404).json({ message: 'Job category not found' });
    }

    // Check if category has child categories
    const hasChildren = await JobCategory.exists({
      parentCategory: req.params.id
    });
    if (hasChildren) {
      return res.status(400).json({
        message: 'Cannot delete category with subcategories'
      });
    }

    await JobCategory.findByIdAndDelete(req.params.id);
    res.json({ message: 'Job category deleted successfully' });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error deleting job category', error: error.message });
  }
});

module.exports = router;
