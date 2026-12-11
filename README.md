# Recuperador de Créditos do Simples Nacional

Protótipo de apuração de créditos tributários de empresas do Simples Nacional: leitura de XML e do extrato do PGDAS-D, segregação de receitas, atualização pela Selic e relatório. Inclui um servidor local com integrações a fontes gratuitas do governo.

**Aviso.** O resultado é minuta de trabalho e exige revisão jurídica e fiscal. A tabela de NCM monofásicas é parcial e sem controle de vigência.

## Como executar

Requer Node.js 20 ou superior. Não há dependências externas.

```bash
cp .env.example .env     # preencha o necessário
npm start                # abre em http://127.0.0.1:3000
npm test
```

No terminal aparece a senha de acesso (ou use `APP_TOKEN`). Informe-a no quadro "Integrações com fontes do governo", no Módulo 1. O arquivo `public/index.html` também funciona sozinho no navegador, sem as integrações.

## Publicação na internet, com login

Serviço web em Node, comando de início `npm start`, verificação de saúde em `/healthz`. Defina no painel da hospedagem, nunca no repositório:

| Variável | Conteúdo |
|---|---|
| `HOST` | `0.0.0.0` |
| `APP_LOGIN` e `APP_SENHA` | Usuário único; senha com 12 ou mais caracteres |
| `APP_USERS` | Alternativa para vários usuários, com senhas em hash (`npm run usuario -- nome`) |
| `APP_SENHA_INICIAL` e `APP_LOGIN_INICIAL` | Primeiro acesso (usuário padrão `administrador`): abre somente a tela de troca, que gera a linha para `APP_USERS` |

Sem usuário configurado, o acesso fica bloqueado, salvo se `APP_ACESSO_LIVRE=sim`, que desativa o login (limite global de 60 consultas por minuto; o certificado continua ignorado). Para religar o login, remova essa variável. A sessão dura 8 horas e termina quando o servidor reinicia; cinco erros bloqueiam o usuário naquele endereço por 15 minutos. Na internet, o certificado é ignorado e as consultas que dependem dele ficam ocultas. Não há perfis de permissão nem segundo fator. O login protege o servidor, não o código, que está neste repositório.

## Análises, configurações e versões (v0.12.0)

Três abas novas. **Análises** lista e numera os documentos juntados (NF-e e NFC-e, extratos e recibos do PGDAS-D, NFS-e, cancelamentos, inutilizações e arquivos recusados), valida cada um (dígito verificador da chave de acesso, protocolo de autorização, ambiente, cancelamento, confronto entre recibo e extrato), aponta os documentos que faltam por módulo e permite marcar e salvar a análise com número (AN-0001...) e excluí-la. **Configurações** mostra os parâmetros do sistema, o estado do servidor e os dados em uso, e exporta a configuração em JSON. **Versões** traz o histórico e os defeitos conhecidos.

O registro de análises fica em `data/analises.json`, com a lista dos documentos, os pendentes e os resultados, sem o conteúdo dos XML e PDF. Cada usuário vê só as suas; com acesso livre, todos compartilham o mesmo conjunto. Em hospedagem gratuita o disco é apagado a cada reinício ou nova publicação: só com disco persistente e `DATA_PERSISTENTE=sim` o registro é duradouro. Rotas: `GET /api/analises`, `GET /api/analise?numero=`, `POST /api/analises`, `DELETE /api/analises?numero=` (as duas últimas exigem a mesma origem). Não há controle de perfis nem trilha de auditoria da exclusão.

## Cabeçalho (v0.13.0 e v0.13.1)

Teclas quadradas só com ícone (título ao passar o mouse) e a versão do sistema no canto direito. O par de teclas de tema (sol e lua) alterna entre o escuro (padrão, cores da Mallora) e o claro, e a ativa fica destacada; a escolha fica guardada neste navegador (`rs-tema`). A de atualizar recalcula a tela e, com o servidor, consulta a versão: havendo versão nova, avisa e só recarrega no clique seguinte, porque o recarregamento descarta os documentos importados. A de configurações abre a aba 9.

## Integrações

| Fonte | Função | Certificado | Rota local |
|---|---|---|---|
| Banco Central, SGS 4390 | Selic mensal, sem o mês em curso | Não | `GET /api/selic` |
| Siscomex, tabela NCM | Existência e vigência do código | Não | `POST /api/ncm` |
| IBGE, API CNAE | Descrição da subclasse | Não | `GET /api/cnae` |
| NF-e, distribuição nacional | Documentos de interesse do CNPJ (janela de 3 meses) | A1 | `POST /api/nfe/capturar` |
| SEFA/PR, consulta de protocolo | Cancelamento de NF-e e NFC-e do Paraná | A1 | `POST /api/nfe/situacao` |
| NFS-e, Ambiente de Dados Nacional | Notas de serviço e eventos | A1 | `POST /api/nfse/capturar` |
| Dados abertos do CNPJ | Datas de opção e exclusão do Simples | Não | `npm run cnpj-simples -- arquivo CNPJ` |

Para o CNPJ, baixe e descompacte o arquivo "Simples" dos dados abertos da Receita Federal.

## Estado da validação

Os testes usam respostas **simuladas**. Nenhuma integração foi executada contra os serviços reais do governo. Antes do uso em produção, valide cada uma com `AMBIENTE=2` (NF-e, NFS-e e SEFA/PR) e confira endereços e leiautes na documentação oficial vigente. Os campos da resposta do ADN e a estrutura do JSON da NCM, em especial, devem ser confirmados.

## O que não está ligado

| Item | Motivo |
|---|---|
| Declarações PGDAS-D e pagamentos de DAS | Não localizada API governamental gratuita; importar os PDFs |
| Serpro Integra Contador e outros serviços pagos | Excluídos por decisão do projeto |
| Download de DF-e do Portal Receita/PR | Portal sem API localizada |
| Tabela SPED 4.3.10 | Arquivo Word, sem API; importação ainda não implementada |
| APIs de apuração da CBS | Não alcançam créditos pretéritos do Simples |

As NF-e e NFC-e de venda da própria empresa não são obtidas pela distribuição nacional: importe-as do sistema emissor ou do portal estadual. As NFS-e capturadas são gravadas, mas ainda não entram nos cálculos.

## Segurança e dados

O servidor escuta apenas em `127.0.0.1`, exige senha em todas as rotas `/api`, não habilita CORS e não transmite nem retifica declarações. Os XML capturados, o cursor (NSU) e o registro das consultas ficam em `data/`, sem criptografia própria: proteja o disco e o acesso à máquina. Não apague `data/estado.json`, pois repetir consultas pode caracterizar consumo indevido.

**Este repositório não deve receber certificados, senhas, arquivo `.env` nem documentos de clientes.** O `.gitignore` reduz o risco, mas não substitui a conferência antes de cada envio. O tratamento de dados de terceiros observa a Lei nº 13.709/2018, e a consulta com certificado pressupõe autorização do titular.

A leitura de PDF carrega a biblioteca pdf.js a partir de `cdnjs.cloudflare.com`.

## Módulo 7: serviços, DIFAL e diagnóstico

Cruza extratos do PGDAS-D, NFS-e (padrão nacional e ABRASF) e NF-e. Cada apontamento traz inconsistência, correção, procedimento, base legal e prova, classificado como crédito provável, risco de débito, a conferir, sanear ou prazo esgotado.

| Alcance | Situação |
|---|---|
| Recálculo dos Anexos III, IV e V, 1ª a 5ª faixas | Coberto, até 12/2026 |
| Fator r, ISS retido, exportação, local do ISS, retenção previdenciária | Coberto, sujeito a conferência |
| DIFAL nas entradas e destacado em vendas a não contribuinte | Depende das alíquotas e leis cadastradas |
| Isenções, reduções, imunidades e regras municipais | Cadastro do usuário; pré-carregada só a isenção de ICMS do Paraná, não marcada como conferida |
| 6ª faixa, competências de 2027 em diante | Não recalculado |

A lógica está em `public/motor.js`; os testes, em `test/motor.test.js`. Não foi validado com NFS-e, NF-e de DIFAL ou extratos com fator r reais.

## Versão 0.10.0 (força-tarefa)
Correção das falhas F1 a F8 da auditoria (F9 permanece como "conferir"), consolidação sem soma de valores sobrepostos, Módulo 7 no relatório do Módulo 6, leitura de CF-e SAT e ZIP64, lista de arquivos rejeitados, tabela própria de NCM com vigência, prova de substituição tributária e de exportação, aviso de Selic desatualizada.

Alíquotas modais de ICMS das 27 UFs: coletadas em fontes secundárias, **não conferidas em fonte oficial**, sem alíquotas por produto, adicionais específicos ou benefícios. Anotações por Município são feitas pelo usuário; a ferramenta não traz alíquotas nem benefícios de ISS. Sem validação com documentos reais nas novas rotinas.

## Versão 0.11.0 (em ramo local até ordem de publicação)

Isenção do Simples no Paraná passa a citar a Lei nº 15.562/2007, art. 2º. A alíquota modal do Paraná aponta o texto consolidado da SEFA (continua não marcada como conferida). Módulo 4: alerta e linha em conferência para vendas com ST, no Paraná, de itens do segmento 21 do CEST a partir de 03/2026 (Decretos nº 12.828/2026 e nº 12.924/2026). Premissas a conferir: correspondência do segmento 21 com as Seções IV e XXIII do Anexo IX; tratamento do estoque com imposto retido; termo inicial do Decreto nº 12.924/2026 (há fonte divergente). Regras pré-carregadas guardadas no navegador são atualizadas quando a norma citada muda.
