/** @type {import('stylelint').Config} */
export default {
  extends: ["stylelint-config-recommended"],
  rules: {
    "at-rule-no-unknown": [true, { ignoreAtRules: ["plugin"] }],
    "no-descending-specificity": null,
  },
};
