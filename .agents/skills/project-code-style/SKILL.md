---
name: project-code-style
description: Aplicar as convenções locais de formatação e legibilidade ao escrever, revisar ou refatorar TypeScript e JavaScript neste projeto, ou ao configurar Prettier e ESLint para essas convenções. Abrange espaçamento vertical, chaves obrigatórias, quebras de propriedades e argumentos, preferência por enums e early returns.
---

# Estilo de código do projeto

Aplicar as preferências fornecidas pelo usuário no arquivo de definições de estilo. Preservar comportamento, contratos externos e os limites da tarefa. A criação ou invocação desta skill não autoriza uma reformatação geral do repositório por si só.

## Convenções

- Não usar ponto e vírgula como terminador de instruções. Preservar os separadores obrigatórios de um `for` clássico e os casos em que a inserção automática de ponto e vírgula exige proteção sintática.
- Deixar uma linha em branco após o fechamento de um bloco com `}` e após cada declaração de variável ou constante, quando houver outra instrução no mesmo nível. Separar também declarações consecutivas.
- Deixar uma linha em branco antes de instruções iniciadas por palavras reservadas, como `if`, `for`, `function`, `return`, `throw`, `switch` e `try`, quando existir uma instrução anterior no bloco.
- Usar chaves em `if`, `else` e laços, incluindo `for`, mesmo com uma única instrução. O corpo deve ficar em linhas separadas das chaves: não compactar `{return}` na mesma linha. Manter a chave de abertura na mesma linha do fechamento da condição, inclusive quando a condição ocupar várias linhas.
- Não adicionar comentários que apenas repitam o código. Preservar comentários necessários de segurança, licenciamento, restrições externas e decisões cujo motivo não seja evidente.
- Declarar cada propriedade em uma linha própria quando um objeto ou interface possuir mais de uma propriedade. Colocar abertura e fechamento em linhas separadas das propriedades. Objetos com uma propriedade podem permanecer em uma linha.
- Ao chamar uma função ou método com mais de dois argumentos, colocar cada argumento em uma linha e o fechamento da chamada em linha própria. Não exigir essa quebra apenas por haver mais de dois parâmetros em uma assinatura de função; a preferência original trata das chamadas.
- Em TypeScript, preferir `enum` para conjuntos nomeados de valores permitidos em vez de espalhar literais ou declarar uniões de literais equivalentes. Preservar os valores textuais usados por APIs e dados persistidos. Não transformar literais avulsos em enums nem alterar tipos de bibliotecas externas para satisfazer essa preferência. Em JavaScript, não introduzir sintaxe exclusiva de TypeScript.
- Em arquivos de exportação ou barrels, separar cada declaração de `export` da seguinte por uma linha em branco. Uma exportação com várias linhas continua sendo uma única declaração.
- Localizar todas as declarações de `import`, incluindo imports de tipos, no início do arquivo. Preservar a ordem relativa de imports com efeitos colaterais e o funcionamento dos mocks de testes.
- Localizar todas as declarações de `export` no final do arquivo. Declarar funções, classes, enums, interfaces, tipos e constantes no corpo do módulo e exportá-los ao final com `export { ... }` e `export type { ... }`. Preservar nomes, aliases, reexports, exports padrão e ordem de inicialização.
- Preferir `const` a `var` ou `let`. Não usar `var`; usar `let` apenas quando reatribuição ou inicialização posterior em outro escopo exigir isso. Não trocar reatribuição por mutação artificial de um objeto apenas para escrever `const`.
- Preferir early returns e cláusulas de guarda a condicionais aninhadas, preservando ordem de execução, efeitos colaterais e liberação de recursos.

Interpretar linhas em branco como separação entre construções completas. Não inserir linhas vazias dentro do cabeçalho de um `for`, separar `}` de `else`, `catch` ou `finally`, interromper encadeamentos sintáticos, nem adicionar linhas vazias no início ou fim de um bloco ou arquivo. Uma única linha em branco pode satisfazer simultaneamente duas regras.

## Exemplos de blocos

### Uma única instrução

ERRADO:

```typescript
if (stopping) {return}
```

CERTO:

```typescript
if (stopping) {
  return
}
```

### Condição em várias linhas

ERRADO:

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

CERTO:

```typescript
if (
  owner.host !== hostname() ||
  !Number.isSafeInteger(owner.pid) ||
  owner.pid! <= 0
) {
  throw new Error(
    'Lock inválido ou de outro host; verifique antes de removê-lo.',
  )
}
```

## Prettier e ESLint

Ao receber um pedido para configurar as ferramentas:

1. Inspecionar as configurações, versões instaladas e comandos existentes antes de editar.
2. Definir `semi: false` na configuração efetiva do Prettier, preservando opções não relacionadas.
3. Implementar chaves obrigatórias com `curly: ['error', 'all']` e blocos expandidos com `@stylistic/brace-style: ['error', '1tbs', { allowSingleLine: false }]`, quando compatíveis com a configuração instalada. Habilitar também `prefer-const`, `no-var` e verificar a posição de imports e exports.
4. Avaliar regras de espaçamento entre instruções e quebras de propriedades/argumentos no ESLint ou em plugins compatíveis. Não inventar opções do Prettier: ele não oferece configuração nativa para todas essas preferências.
5. Manter as convenções que não forem automatizadas como critérios de revisão. Explicar qualquer conflito demonstrado entre formatter e linter e resolver a configuração dentro do escopo autorizado, sem prometer que `semi: false` implementa todas as regras.

Ao receber apenas um pedido para escrever, revisar ou refatorar código, aplicar as convenções aos trechos envolvidos. Não instalar plugins nem modificar configurações globais sem que isso faça parte da tarefa.

## Exemplo de código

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

## Verificação

- Revisar o diff quanto às convenções e à preservação do comportamento.
- Executar os comandos de formatação e lint disponíveis e adequados à alteração. Se houver mudança de lógica ou de tipos, executar também a verificação de tipos e os testes correspondentes.
- Quando solicitado ajustar as configurações do projeto inteiro, conferir que formatter e linter aceitam o mesmo resultado.
- Informar regras que permanecem manuais e validações não executadas. Não adicionar testes que apenas comparem texto de código, comentários ou linhas em branco.
