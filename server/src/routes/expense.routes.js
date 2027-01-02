const express = require("express");
const c = require("../controllers/expense.controller");

const router = express.Router({ mergeParams: true });

router.post("/", c.create);
router.get("/", c.list);
router.post("/preview", c.preview);
router.get("/:expenseId", c.get);
router.patch("/:expenseId", c.update);
router.delete("/:expenseId", c.remove);

module.exports = router;
