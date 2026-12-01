function isExport(statement) {
  return statement.type.startsWith('Export')
}

function isImport(statement) {
  return statement.type === 'ImportDeclaration'
}

function bindingNames(pattern) {
  if (pattern.type === 'Identifier') {
    return [pattern.name]
  }

  if (pattern.type === 'RestElement') {
    return bindingNames(pattern.argument)
  }

  if (pattern.type === 'AssignmentPattern') {
    return bindingNames(pattern.left)
  }

  if (pattern.type === 'ArrayPattern') {
    return pattern.elements.filter(Boolean).flatMap(bindingNames)
  }

  return pattern.properties.flatMap((property) =>
    bindingNames(property.value ?? property.argument),
  )
}

function declaredNames(declaration) {
  if (declaration.type === 'VariableDeclaration') {
    return declaration.declarations.flatMap((variable) =>
      bindingNames(variable.id),
    )
  }

  return [declaration.id.name]
}

function hasIncorrectOrder(statements) {
  let bodyStarted = false

  let exportsStarted = false

  for (const statement of statements) {
    if (isImport(statement)) {
      if (bodyStarted) {
        return true
      }

      continue
    }

    bodyStarted = true

    if (isExport(statement)) {
      if (
        statement.type === 'ExportNamedDeclaration' &&
        statement.declaration
      ) {
        return true
      }

      exportsStarted = true

      continue
    }

    if (exportsStarted) {
      return true
    }
  }

  return false
}

function reorganize(source, statements) {
  const imports = []

  const exports = []

  const valueNames = []

  const typeNames = []

  const edits = []

  for (const statement of statements) {
    if (isImport(statement)) {
      imports.push(source.getText(statement))
      edits.push({
        range: statement.range,
        replacement: '',
      })

      continue
    }

    if (!isExport(statement)) {
      continue
    }

    if (statement.type === 'ExportNamedDeclaration' && statement.declaration) {
      const declaration = statement.declaration

      const names = declaredNames(declaration)

      const target = statement.exportKind === 'type' ? typeNames : valueNames

      target.push(...names)
      edits.push({
        range: [statement.range[0], declaration.range[0]],
        replacement: '',
      })

      continue
    }

    exports.push(source.getText(statement))
    edits.push({
      range: statement.range,
      replacement: '',
    })
  }

  let body = source.getText()

  for (const edit of edits.sort(
    (left, right) => right.range[0] - left.range[0],
  )) {
    body =
      body.slice(0, edit.range[0]) +
      edit.replacement +
      body.slice(edit.range[1])
  }

  const namedExports = [
    valueNames.length ? `export { ${valueNames.join(', ')} }` : '',
    typeNames.length ? `export type { ${typeNames.join(', ')} }` : '',
  ]

  return (
    [...imports, body.trim(), ...namedExports, ...exports]
      .filter(Boolean)
      .join('\n\n') + '\n'
  )
}

const moduleOrder = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    schema: [],
    messages: {
      order:
        'Mantenha imports no início, declarações no corpo e exports no final do arquivo.',
    },
  },
  create(context) {
    return {
      'Program:exit'(program) {
        const statements = program.body

        if (!hasIncorrectOrder(statements)) {
          return
        }

        // Moving an evaluated default export could change initialization order.
        const defaultInMiddle = statements.some(
          (statement, index) =>
            statement.type === 'ExportDefaultDeclaration' &&
            statements.slice(index + 1).some((next) => !isExport(next)),
        )

        context.report({
          node: program,
          messageId: 'order',
          fix: defaultInMiddle
            ? undefined
            : (fixer) =>
              fixer.replaceText(
                program,
                reorganize(context.sourceCode, statements),
              ),
        })
      },
    }
  },
}

export default moduleOrder
