import moduleOrder from './module-order.mjs'

function requireNewline(context, preceding, following) {
  if (preceding.loc.end.line !== following.loc.start.line) {
    return
  }

  context.report({
    node: following,
    messageId: 'newline',
    fix: (fixer) => fixer.insertTextBefore(following, '\n'),
  })
}

const multilineArguments = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    schema: [],
    messages: {
      newline:
        'Use uma linha por argumento em chamadas com mais de dois argumentos.',
    },
  },
  create(context) {
    const source = context.sourceCode

    function check(node) {
      const argumentsList = node.arguments

      if (argumentsList.length <= 2) {
        return
      }

      for (const argument of argumentsList) {
        const first = source.getFirstToken(argument)

        const preceding = source.getTokenBefore(first)

        requireNewline(
          context,
          preceding,
          first,
        )
      }

      const closing = source.getLastToken(node)

      requireNewline(
        context,
        source.getTokenBefore(closing),
        closing,
      )
    }

    return {
      CallExpression: check,
      NewExpression: check,
    }
  },
}

export default {
  rules: {
    'multiline-arguments': multilineArguments,
    'module-order': moduleOrder,
  },
}
