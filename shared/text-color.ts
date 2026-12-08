/** Literal CSS colors only; excludes URLs, variables and executable CSS expressions. */
export const TEXT_COLOR =
  /^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|(?:rgb|hsl)a?\([\d.,%+\s-]+\)|[a-z]+)$/i;
