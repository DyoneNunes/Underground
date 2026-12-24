# Manual do Operador — Underground Tattoo & Barber

Guia prático para operar o painel administrativo (**CMS Multisite**) do portal **Underground 027**. Todos os caminhos, botões e limites descritos aqui refletem exatamente o funcionamento atual do sistema.

---

## Sumário

1. [Acesso e Perfis de Usuário](#1-acesso-e-perfis-de-usuário)
2. [Como Criar um Novo Template (Unidade / Site)](#2-como-criar-um-novo-template-unidade--site)
3. [Como Criar e Gerenciar Usuários](#3-como-criar-e-gerenciar-usuários)
4. [Como Adicionar Fotos e Imagens](#4-como-adicionar-fotos-e-imagens)
5. [Como Trabalhar com Vídeos e Áudio / Músicas](#5-como-trabalhar-com-vídeos-e-áudio--músicas)
6. [Gerenciando Serviços, Equipe e Eventos](#6-gerenciando-serviços-equipe-e-eventos)
7. [Seções & Fundos (Layout e Card de WhatsApp)](#7-seções--fundos-layout-e-card-de-whatsapp)
8. [Agendamentos, Contato & Mapa](#8-agendamentos-contato--mapa)
9. [Rádio Global (027 FM)](#9-rádio-global-027-fm)
10. [Boas Práticas, Limites e Limitações Atuais](#10-boas-práticas-limites-e-limitações-atuais)

---

## 1. Acesso e Perfis de Usuário

- **Tela de login:** acesse `/admin/login` (em ambiente local padrão: `http://localhost:3004/admin/login`).
- **Painel administrativo:** após entrar, você é redirecionado para `/admin`.

Existem dois níveis de permissão no sistema:

| Perfil | O que pode fazer |
| --- | --- |
| **`SUPER_ADMIN`** | Acesso total. Cria e exclui templates/unidades, altera `slug`, ordem e visibilidade no portal, cria/edita/exclui usuários (`SITE_ADMIN`), controla a **Rádio Global** e gerencia o conteúdo de qualquer unidade. |
| **`SITE_ADMIN`** | Administrador de **uma unidade específica** vinculada à sua conta. Edita identidade visual (nome, título, subtítulo, badge e cor), seções, serviços, equipe, eventos, hero/carrossel, links de música, contato e agendamentos da sua unidade — além de poder atualizar o próprio nome e senha. |

### Selecionando a unidade ativa
No menu lateral esquerdo, em **Unidade / Site Ativo**, escolha o template que deseja gerenciar. Ao lado, o link **Abrir site público** abre a página pública (`/<slug>`) em uma nova aba para você conferir as alterações na hora.

---

## 2. Como Criar um Novo Template (Unidade / Site)

> **Quem pode criar:** apenas **`SUPER_ADMIN`**.

Cada **Template** representa uma página/unidade independente no portal (por exemplo: `tattoo`, `barber`, `store`, `estudio-som`), com sua própria URL (`/<slug>`), cor de destaque, seções, conteúdo e administradores.

### Passo a passo — Criando do zero

1. No menu lateral esquerdo do `/admin`, clique no botão **Novo Template** (se ainda não existir nenhum cadastrado, clique em **Criar Primeiro Template** no centro da tela).
2. Preencha os dados principais:
   - **Nome do Template / Unidade \*** *(obrigatório)*: nome exibido no portal e no menu (ex.: `Estúdio de Música`).
   - **Slug / Rota URL**: endereço público da página (ex.: `music` cria `/music`). Se deixar em branco, o sistema gera automaticamente a partir do nome.
     - *Atenção:* não use rotas reservadas pelo sistema (`admin`, `api`, `login`, `uploads`, `_next`).
   - **Título do Hero \*** *(obrigatório)*: manchete principal no topo da página.
   - **Subtítulo**: texto de apoio exibido abaixo do título principal.
   - **Etiqueta / Badge**: selo curto de identificação (ex.: `ESTÚDIO DE SOM`).
   - **Ordem no Portal**: número inteiro que define a posição na tela inicial (`/`) e no menu público.
   - **Cor de Destaque (HEX)**: use o seletor visual de cor ou digite o código `#RRGGBB` (padrão: `#C41E3A`).
3. Escolha as ferramentas iniciais da unidade (podem ser ajustadas depois em **Seções & Fundos**):
   - `[x]` **Incluir Ferramenta de Agenda / Agendamentos**
   - `[x]` **Incluir Card de Chamadas para WhatsApp**
   - `[x]` **Incluir Seção de Links de Música**
4. *(Opcional recomendado)* Marque **Criar usuário com email e senha neste processo** para já criar o login do responsável por este template:
   - **Nome do Usuário \***
   - **Email de Login \***
   - **Senha de Acesso \*** *(mínimo de 6 caracteres)*
5. Clique em **Criar Template**.

O sistema já cria automaticamente o template com as **8 seções padrão** configuradas e o registro inicial de contato.

### Editando, ativando/desativando ou excluindo um template

1. Selecione a unidade em **Unidade / Site Ativo**.
2. Clique na aba **Template & Acesso**.
3. No cartão **Identidade e Configurações da Tela**:
   - Edite nome, badge, título, subtítulo ou cor e clique em **Salvar Template**.
   - Se for `SUPER_ADMIN`, você também pode alterar a **Ordem no Portal**, o **Slug / Rota URL** e marcar/desmarcar **Template ativo (visível no portal e menu público)** *(o template padrão `PADRÃO` permanece sempre ativo)*.
4. Para **excluir** um template não-padrão (`SUPER_ADMIN`), clique em **Excluir Unidade** no canto superior direito da tela.
   - ⚠️ **Cuidado:** excluir um template apaga permanentemente todos os serviços, profissionais, eventos, imagens do hero, links de música, mensagens e usuários `SITE_ADMIN` exclusivos vinculados a ele.

---

## 3. Como Criar e Gerenciar Usuários

> **Quem pode criar/excluir usuários:** apenas **`SUPER_ADMIN`**. A interface cria usuários com perfil **`SITE_ADMIN`** vinculados a um template específico.

### Opção A — Criar junto com um novo template
No modal **Novo Template** (passo 4 da seção anterior), marque **Criar usuário com email e senha neste processo**.

### Opção B — Criar usuário para um template já existente
1. No seletor **Unidade / Site Ativo**, escolha o template ao qual o usuário terá acesso.
2. Abra a aba **Template & Acesso**.
3. Role até o bloco **Usuários com Acesso a este Template** e clique em **Novo Usuário**.
4. Preencha:
   - **Nome Completo \***
   - **Email de Login \*** *(único no sistema, sem repetir emails já cadastrados)*
   - **Senha Inicial \*** *(mínimo de 6 caracteres)*
5. Clique em **Criar Usuário**.

O novo operador já pode acessar `/admin/login` com esse e-mail e senha e verá apenas o template ao qual foi vinculado.

### Editar ou remover um usuário
- **Pelo `SUPER_ADMIN`:** na tabela de **Usuários com Acesso a este Template**, clique no ícone de **lápis (Editar)** para alterar nome, e-mail ou definir uma nova senha (deixe a senha em branco para manter a atual), ou no ícone de **lixeira (Excluir)** para remover o acesso.
- **Pelo próprio `SITE_ADMIN`:** na mesma tabela, ele pode clicar em **Editar** na sua própria conta para atualizar o nome ou trocar a senha (nesse caso, precisa informar a **Senha Atual**). Apenas o `SUPER_ADMIN` pode alterar o e-mail de login.

---

## 4. Como Adicionar Fotos e Imagens

### Regras técnicas de imagem (backend)
- **Formatos aceitos:** JPEG (`.jpg` / `.jpeg`), PNG (`.png`), WebP (`.webp`) e GIF (`.gif`).
- **Tamanho máximo:** **10 MB** por arquivo.
- As imagens ficam salvas no servidor em `data/uploads/images/` (persistido fora do container Docker).

### Onde adicionar cada tipo de imagem no `/admin`

| Onde vai aparecer no site | Aba no Painel (`/admin`) | Como cadastrar |
| --- | --- | --- |
| **Carrossel principal do topo e capa do Portal (`/`)** | **Hero & Carrossel** | Clique em **+ Adicionar Novo** → selecione a **Imagem de Fundo \*** *(obrigatória no cadastro)* → preencha **Texto Alternativo (Alt)** (acessibilidade/SEO) e **Ordem** (`0`, `1`, `2`…) → **Cadastrar**. |
| **Imagem de fundo de cada seção da página** | **Seções & Fundos** | Em qualquer seção ativa, clique em **Enviar fundo** (ou **Trocar fundo** / **Remover fundo**). O upload acontece na hora em que você escolhe o arquivo. |
| **Catálogo de serviços / produtos** | **Serviços / Produtos** | Clique em **+ Adicionar Novo** → preencha **Nome \***, **Descrição**, **Ordem** e envie uma **Imagem (opcional)** → **Cadastrar**. |
| **Fotos dos tatuadores / barbeiros / equipe** | **Equipe / Artistas** | Clique em **+ Adicionar Novo** → preencha **Nome \***, **Especialidade**, **Biografia** e envie a **Foto (opcional)** → **Cadastrar**. |
| **Flyers / banners de eventos** | **Eventos** | Clique em **+ Adicionar Novo** → preencha **Título \***, **Descrição**, **Data \***, **Local** e envie a **Imagem (opcional)** → **Cadastrar**. |

> 💡 **Dica importante sobre a capa do Portal (`/`):** a tela inicial dividida do site busca automaticamente a **primeira imagem ativa** de **Hero & Carrossel** da unidade (ou, se não houver nenhuma, a imagem de fundo da seção `hero`). Mantenha pelo menos uma foto em **Hero & Carrossel** para que o card da unidade no portal tenha impacto visual.

---

## 5. Como Trabalhar com Vídeos e Áudio / Músicas

### ⚠️ Esclarecimento importante sobre vídeos
No estado atual do sistema, **não há upload direto de arquivos de vídeo** (`.mp4`, `.mov`, `.webm`) para o servidor — o módulo de upload (`Multer`) aceita apenas **imagens** (até 10 MB) e **áudio** (até 50 MB).

Para publicar **vídeos** ou conteúdos em movimento no site hoje, utilize os dois canais oficiais com suporte a **YouTube**:

### Canal 1 — Vídeos e Playlists na página do Template (`Links de Música`)
1. Selecione a unidade em **Unidade / Site Ativo**.
2. Certifique-se de que a seção **Playlists & Links de Música** está ativa em **Seções & Fundos**.
3. Vá na aba **Links de Música** e clique em **+ Adicionar Novo**.
4. Preencha:
   - **Título da Música ou Playlist \***
   - **Artista / Curadoria**
   - **Plataforma:** escolha **`YouTube Link`** *(ou Spotify Link, SoundCloud Link, Áudio Direto / MP3)*.
   - **URL do Link \***: cole o link completo (`https://...`).
   - **Ordem**: número de ordenação.
5. Clique em **Cadastrar**. O card aparecerá na seção `#musicas` da página pública da unidade.

### Canal 2 — Vídeos do YouTube, Spotify e MP3 na `Rádio Global`
> **Quem pode gerenciar:** apenas **`SUPER_ADMIN`**.

1. Abra a aba **Rádio Global** no menu lateral.
2. Clique em **+ Adicionar Novo**.
3. Em **Tipo de Faixa**, escolha uma das 3 origens suportadas:
   - **Arquivo MP3 / Áudio:** envie um arquivo de áudio do computador (`.mp3`, `.wav`, `.ogg` ou `.aac`, máximo **50 MB**).
   - **Link do YouTube (Vídeo ou Playlist):** cole uma URL `https://www.youtube.com/watch?v=...` ou `playlist?list=...`.
     - *Obs.: vídeos que o autor bloqueou para incorporação em sites externos não tocam no player.*
   - **Link do Spotify (Música, Álbum ou Playlist):** cole uma URL `https://open.spotify.com/...`.
     - *Obs.: visitantes não logados no Spotify ouvem prévia de 30s; usuários logados ouvem completo.*
4. Preencha **Título da Faixa \***, **Artista** e **Ordem**, e clique em **Cadastrar**.

> 📌 Se no futuro o estúdio precisar subir vídeos `.mp4`/`.webm` diretamente no Hero ou em uma galeria de portfólio em vídeo, será necessário adicionar um endpoint e componente de vídeo no backend/frontend.

---

## 6. Gerenciando Serviços, Equipe e Eventos

Nas abas **Serviços / Produtos**, **Equipe / Artistas**, **Eventos**, **Hero & Carrossel**, **Links de Música** e **Rádio Global**, a operação segue o mesmo padrão:

- **Criar:** botão **+ Adicionar Novo** no canto superior direito.
- **Editar:** ícone de **lápis** na coluna **Ações** da tabela.
- **Ativar / Desativar sem apagar:** clique diretamente no selo **Ativo** / **Inativo** (ou **Ativa** / **Inativa**) na coluna **Status**. Itens inativos ficam guardados no painel, mas somem do site público.
- **Excluir:** ícone de **lixeira** na coluna **Ações** (remove o registro e o arquivo de imagem/áudio associado no disco).

---

## 7. Seções & Fundos (Layout e Card de WhatsApp)

Na aba **Seções & Fundos**, você controla a estrutura da página pública da unidade selecionada:

1. **Ativar ou remover seções:** as **8 seções disponíveis** no sistema são:
   - `Hero & Carrossel`
   - `Serviços / Catálogo`
   - `Equipe / Artistas`
   - `Agenda & Agendamento`
   - `Chamada Direta WhatsApp`
   - `Playlists & Links de Música`
   - `Eventos & Convenções`
   - `Contato & Mapa`
   - Use **Remover** nas seções ativas ou **Adicionar** na grade inferior **Adicionar Seção Disponível**.
2. **Reordenar:** use os botões de seta **Subir (▲)** e **Descer (▼)** em cada cartão ativo.
3. **Configurar Card do WhatsApp:** quando a seção **Chamada Direta WhatsApp** estiver ativa, edite dentro do cartão dela:
   - **Título do Card WhatsApp**
   - **Descrição do Card**
   - **Mensagem Pré-preenchida do WhatsApp**
4. **Salvar alterações:** sempre que mudar ordem, ativação ou textos do WhatsApp, aparece o aviso **`Alterações não salvas`** — clique em **Salvar Seções e Ordem** para aplicar no site público. *(O upload/remoção de imagem de fundo é salvo na hora.)*

---

## 8. Agendamentos, Contato & Mapa

### Aba `Agendamentos`
- Lista as reservas feitas pelo formulário público da unidade: **Cliente**, **Telefone**, **Profissional**, **Data**, **Horário**, **Serviço** e **Status** (`Pendente`, `Confirmado`, `Cancelado`).
- Em agendamentos **Pendentes**, use os ícones de **Confirmar (✓)** ou **Cancelar (✕)**. Você também pode **Excluir (lixeira)** um registro.
- *Observação técnica:* os horários disponíveis exibidos ao cliente na agenda vêm da tabela `work_schedules` do banco de dados (`WorkSchedule` por profissional e dia da semana). Hoje o `/admin` ainda não possui tela gráfica para cadastrar esses turnos semanais — novos horários de atendimento são configurados via API/banco de dados.

### Aba `Contato & Mapa`
Preencha os dados usados nos botões de WhatsApp, no rodapé/seção de contato e no mapa interativo (OpenStreetMap):
- **Telefone** (ex.: `(11) 99999-0000`)
- **WhatsApp (DDI + DDD + Número)** (apenas dígitos, ex.: `5527999990000`)
- **Email** e **Instagram** (ex.: `@underground`)
- **Endereço Completo**
- **Latitude** e **Longitude** (ex.: `-20.3155`, `-40.3128` — você pode copiar do Google Maps clicando com o botão direito no ponto do estúdio)
- Clique em **Salvar Contato**.

---

## 9. Rádio Global (027 FM)

Exclusiva do **`SUPER_ADMIN`**, a aba **Rádio Global** controla o player persistente que aparece em todo o portal:
- **Colocar no Ar / Tirar do Ar:** alterna o status entre **`NO AR`** (player visível e disponível em todas as páginas públicas) e **`FORA DO AR`** (player oculto nas páginas públicas).
- **Playlist:** gerencia a ordem (`0`, `1`, `2`…) e o status (`Ativa` / `Inativa`) das faixas em MP3, YouTube e Spotify.

---

## 10. Boas Práticas, Limites e Limitações Atuais

### Resumo dos limites técnicos
- **Imagens:** JPEG, PNG, WebP ou GIF — máximo **10 MB**.
- **Áudios (Rádio Global):** MP3, WAV, OGG ou AAC — máximo **50 MB**.
- **Senhas de usuário:** mínimo de **6 caracteres**.
- **Persistência e backup:** todas as imagens e áudios ficam em `data/uploads/` e o banco em `data/postgres/` (backups automáticos em `data/backups/`).

### Limitações conhecidas da versão atual
1. **Upload direto de vídeo (`.mp4`/`.webm`):** não disponível no CMS; use links do YouTube em **Links de Música** ou **Rádio Global**.
2. **Grade de horários (`WorkSchedule`) dos profissionais:** não possui editor visual no `/admin` atualmente; precisa ser cadastrada no banco/seed para que a seção **Agenda & Agendamento** libere horários.
3. **Mensagens do formulário de contato:** o formulário público salva mensagens no banco (`POST /api/contact/message`), mas a listagem delas no `/admin` não tem aba dedicada ainda (o botão principal de contato também direciona para o WhatsApp).
4. **Criação de outro `SUPER_ADMIN`:** a interface cria apenas usuários `SITE_ADMIN`; novos `SUPER_ADMIN` só são criados via seed/banco.
