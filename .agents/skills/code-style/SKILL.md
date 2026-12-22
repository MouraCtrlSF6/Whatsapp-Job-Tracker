---
name: code-style
description: Apply style, formatting, naming, typing, module organization, and readability conventions when writing, reviewing, or refactoring TypeScript and JavaScript code.
---

## Precedence

1. Existing linter and formatter settings in the project and IDE;

2. Explicit task requirements;

3. SKILL conventions.

When implementing new code, the skill conventions must be applied initially. After the implementation is complete and the conventions have been applied, the linter and formatter settings existing in the project and the global configuration of the IDE used must be applied to what was implemented, preserving these settings as the highest order of precedence.

## Conventions

- *Semicolons*: Do not use semicolons as statement terminators. Preserve the required separators of a classic `for` loop and cases where automatic semicolon insertion requires syntactic protection.

- *Spacing between blocks*: Insert a line break after the closing of a statement block, such as `if`, `for`, `function`, `switch`, `try`, or class methods. Apply only when there is another subsequent statement or declaration. Consider compound constructs, such as `if/else` and `try/catch/finally`, as a single block for spacing purposes.

- *Spacing between logical steps*: Visually group consecutive statements that share the same semantic purpose. Use a blank line to separate logically distinct steps of a function or method, such as validation, data transformation, persistence, and execution of side effects. Avoid artificial separation between statements that make up the same operation.

- *Mandatory use of braces*: Use braces in `if`, `else`, and loops, including `for`, even with a single statement. The body must be on lines separate from the braces: do not compress `{return}` onto the same line. Keep the opening brace on the same line as the closing of the condition, even when the condition spans multiple lines.

- *Comments and readability*: Do not add comments that merely repeat the code. Assume that if a piece of code requires a comment to be explained, it is not clear enough and can be written more clearly and readably. To achieve this, use self-explanatory variable and function names and break down long pieces of code into smaller pieces separated by responsibility through the use of class methods or functions. Use comments when necessary to explain reasons, constraints, technical decisions, or non-intuitive behavior.

- *Line breaks for object properties*: Break lines when declaring properties of objects with more than one property. Place the opening and closing on lines separate from the properties. Objects with one property may remain on a single line. This also applies to inline object types, JSX properties, nested objects, and named exports. Do not require line breaks in imports, destructuring, or destructured parameters. Prefer to keep them on a single line when they comply with the line length limits defined by the project.

- *Line breaks for function arguments*: When calling a function or method with more than two arguments, place each argument on its own line and the closing of the call on its own line. Do not require this line break merely because there are more than two parameters in a function signature; the original preference concerns calls.

- *Preference for enums*: In TypeScript, prefer `enum` for named sets of allowed values instead of scattering literals or declaring equivalent literal unions. Preserve the textual values used by APIs and persisted data. Do not turn standalone literals into enums or change external library types to satisfy this preference. In JavaScript, do not introduce TypeScript-exclusive syntax.

- *Imports and exports*: In export files or barrels, separate each `export` declaration from the next with a blank line. An export spanning multiple lines remains a single declaration.
  - Place all `import` declarations, including type imports, at the beginning of the file. Preserve the relative order of imports with side effects and the functioning of test mocks.
  - Place all `export` declarations at the end of the file. Declare functions, classes, enums, interfaces, types, and constants in the module body and export them at the end using `export { ... }` and `export type { ... }`. Preserve names, aliases, reexports, default exports, and initialization order.

- *Preference for const*: Prefer `const` over `var` or `let`. Do not use `var`; use `let` only when reassignment or later initialization in another scope requires it. Do not replace reassignment with artificial mutation of an object just to write `const`.

- *Preference for early-returns*: Prefer early returns and guard clauses over nested conditionals, preserving execution order, side effects, and resource release.

- *Programming Paradigm*: Prefer implementations based on the object-oriented paradigm over the functional paradigm. Keep uses of the functional paradigm dedicated to functions located in utility files shared by the project.

- *Naming*: Functions and methods must have names beginning with a verb. Classes must have names beginning with nouns. Interfaces must have the prefix I, and classes implementing them must have a name identical to the implemented interface except for the prefix when they are the only class implementing that interface. Variables and constants must justify their reason for existence through their naming.

- *Files and Directories*: Folder names must be written in `kebab-case`. Files, interfaces, classes, and enums in `PascalCase`. Variables, constants, and functions in `camelCase`. Global-scope constants in uppercase `SNAKE_CASE`.

- *Indentation*: Tab size of 2 spaces.

- *Visibility*: Explicit use of access modifiers, such as `public`, `protected`, and `private` when declaring properties and methods.

- *Typing*: Prefer explicit typing in class properties, parameters, and return types of functions and methods, especially in public contracts. Allow type inference in local variables when the type is unambiguous. Prefer `unknown` over `any` when the type of a value is unknown.

- *Booleans*: Prefixes for boolean methods or properties: `is`, `has`, `should`, or `can`. Use `is` for booleans referring to the current instance or directly to the value passed as a parameter to the method. Use `has` in methods that evaluate internal properties of the instance or the property passed as a parameter. Use `should` for the need or indication of an action. Use `can` to represent capability or permission.

- *Code language*: Always write code in **American English (en-US)**: names of variables, functions, methods, components, hooks, contexts, interfaces, types, properties, files, folders, and utilities.

Interpret blank lines as separation between complete constructs. Do not insert blank lines within the header of a `for` loop, separate `}` from `else`, `catch`, or `finally`, interrupt syntactic chains, or add blank lines at the beginning or end of a block or file. A single blank line may satisfy two rules simultaneously.

## Block examples

### Spacing between blocks

INCORRECT

```typescript
class Processor {
  processDocument(document: ApplicationDocument) {
    try {
      _documentRepository.process(document)
    } catch {
      throw new DocumentProcessingError()
    }
  }
  processApplication(application: Application) {
    if (!application.isValid()) {
      throw new InvalidApplicationError()
    }
    for (const document of application.documents) {
      processDocument(document)
    }
    return application
  }
}
```

CORRECT:

```typescript
class Processor {
  processDocument(document: ApplicationDocument) {
    try {
      _documentRepository.process(document)
    } catch {
      throw new DocumentProcessingError()
    }
  }

  processApplication(application: Application) {
    if (!application.isValid()) {
      throw new InvalidApplicationError()
    }

    for (const document of application.documents) {
      processDocument(document)
    }

    return application
  }
}
```

### Spacing between logical steps

INCORRECT:

```typescript
async function registerUser(input: RegisterUserInput) {
  const normalizedEmail = normalizeEmail(input.email)
  const existingUser = await userRepository.findByEmail(normalizedEmail)

  if (existingUser) {
    throw new UserAlreadyExistsError()
  }

  const hashedPassword = await hashPassword(input.password)
  const user = new User(normalizedEmail, hashedPassword)
  await userRepository.save(user)
  await emailService.sendWelcomeEmail(user.email)

  return user
}
```

CORRECT:

```typescript
async function registerUser(input: RegisterUserInput) {
  const normalizedEmail = normalizeEmail(input.email)
  const existingUser = await userRepository.findByEmail(normalizedEmail)

  if (existingUser) {
    throw new UserAlreadyExistsError()
  }

  const hashedPassword = await hashPassword(input.password)
  const user = new User(normalizedEmail, hashedPassword)

  await userRepository.save(user)

  await emailService.sendWelcomeEmail(user.email)

  return user
}
```

### Line breaks for object properties

INCORRECT

```typescript
const {
  id,
  name,
  status,
} = application
```

CORRECT

```typescript
const { id, name, status } = application
```

INCORRECT

```typescript
const person = { name: 'John Doe', age: 22, sex: 'male' }
```

CORRECT

```typescript
const person = {
  name: 'John Doe',
  age: 22,
  sex: 'male'
}
```

### Line breaks for function arguments

INCORRECT

```typescript
sendNotification(destination, application.id, application.status)
```

CORRECT

```typescript
sendNotification(
  destination,
  application.id,
  application.status
)
```


### A single statement

INCORRECT:

```typescript
if (stopping) {return}
```

CORRECT:

```typescript
if (stopping) {
  return
}
```

### Multiline condition

INCORRECT:

```typescript
if (
  owner.host !== hostname() ||
  !Number.isSafeInteger(owner.pid) ||
  owner.pid! <= 0
)
{throw new Error(
  'Lock inválido ou de outro host; verifique antes de removê-lo.',
)}
```

CORRECT:

```typescript
class Owner {
  public constructor(
    private readonly host: string,
    private readonly pid: number
  ) {}

  public isHost(hostname: string): boolean {
    return this.host === hostname
  }

  public hasValidPid(): boolean {
    return Number.isSafeInteger(this.pid) && this.pid! > 0
  }
}

const owner = new Owner()

if (
  !owner.isHost(hostname()) ||
  !owner.hasValidPid()
) {
  throw new Error(
    'Lock inválido ou de outro host; verifique antes de removê-lo.',
  )
}
```

## Prettier and ESLint

Keep existing linter or formatter settings in the project or the IDE used. If available, retain formatting through the format-on-save action.

When receiving only a request to write, review, or refactor code, apply the conventions to the portions involved. Do not install plugins or modify global settings unless this is part of the task.

## Code example

```typescript
enum ApplicationStatus {
  Pending = 'Pendente',
  Applied = 'Aplicado',
}

interface Application {
  id: string
  status: ApplicationStatus
}

function notifyApplication(application: Application) {
  const destination = findDestination(application.id)

  if (!destination) {
    return
  }

  sendNotification(
    destination,
    application.id,
    application.status,
  )
}
```

## Verification

- Review the diff for compliance with the conventions and preservation of behavior.
- Run the available formatting and lint commands appropriate to the change. If there is a change in logic or types, also run type checking and the corresponding tests.
- Report rules that remain manual and validations that were not run. Do not add tests that merely compare code text, comments, or blank lines.