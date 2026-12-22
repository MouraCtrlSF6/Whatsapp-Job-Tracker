# 2A.1 — Preparar o Memcached e os índices

[Índice e regras de entrega](./README.md) · Entrega 2A

**Pré-requisito** — [01 · Remover o migrador e a compatibilidade legada](./01-legado.md)

Disponibilizar um único Memcached na VPS do Lightsail. O bot precisa localizar propostas, operações interrompidas e sessões sem enumerar todas as chaves.

## Pontos de entrada

- [compose.yaml](../../compose.yaml)
- [update-code.sh](../../deploy/update-code.sh)
- [update-container.sh](../../deploy/update-container.sh)
- [config.ts](../../src/shared-kernel/config.ts)
- [dependency-injection.ts](../../src/api/configuration/dependency-injection.ts)

## Implementação

- [ ] Conferir capacidade disponível na VPS antes da implantação. Definir limite de memória com margem para bot, sistema e Docker. Fixar versão da imagem e declarar serviço com verificação de saúde na rede interna do Compose, sem porta publicada nem UDP.
- [ ] Selecionar cliente Node compatível com o runtime, inserção exclusiva, atualização condicional por versão e expiração. Atualizar pacote e lockfile. Configurar endereço, porta e timeout de 3 s em configuração validada, exemplo de ambiente e deploy. Fechar conexões no encerramento.
- [ ] Separar as chaves por ambiente e finalidade. Usar identificadores opacos derivados do escopo e JID para evitar expor telefones. Não registrar chaves, snapshots ou conteúdo.
- [ ] Manter índice das propostas por conversa e índices de descoberta para operações em andamento e sessões vigentes. Usar entradas com validade própria, eliminar referências expiradas e validar JID e escopo ao buscar o registro. Atualizações concorrentes não podem substituir listas inteiras sem conferir a versão.
- [ ] Planejar a ordem de publicação de índice e registro. Antes da escrita externa, garantir que a operação esteja localizável. Se o índice ficar inconsistente, descartar referências órfãs e tratar falta de evidência como incerteza. Não simular transação entre chaves.
- [ ] Distinguir chave ausente de indisponibilidade. Aplicar desde já a [política do cache](./04-01-politica.md). Atualizar apenas o serviço do bot nos deploys de código.

## Critérios de aceite

- [ ] Em ambiente isolado, gravar chaves das três categorias, reiniciar apenas o bot e recuperá-las. Reiniciar o cache e demonstrar que a perda dos dados é possível.
- [ ] Simular expiração, alteração concorrente, falha entre atualizações do índice e do registro, referência órfã e três timeouts. Provar que nenhum acesso cruza conversas.
- [ ] Validar o Compose com configuração fictícia. O host não publica a porta do cache e o serviço do bot consegue acessá-lo.

**Risco aceito.** A expiração fixa um limite de retenção. Falta de memória, reinício da VPS ou perda do índice podem interromper a recuperação antes desse prazo. Monitorar falhas de acesso e expulsões de itens sem coletar conteúdo.

---

**Próxima tarefa** — [2A.2 · Modelar rascunhos e propostas por conversa](./02a-02-agregado.md)
