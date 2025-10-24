class SistemaLicencas {
    constructor() {
        this.database = {
            version: "2.3",
            usuarios: {},
            planos: {
                "VIP Basic": { valor: 197.00, dias_validade: 30, trial: 0 },
                "VIP Gold": { valor: 297.00, dias_validade: 30, trial: 0 },
                "VIP Platinum": { valor: 497.00, dias_validade: 30, trial: 0 },
                "VIP Trial": { valor: 0.00, dias_validade: 7, trial: 7 }
            },
            configuracoes: {
                dias_alerta_expiracao: 7,
                dias_alerta_cobranca: 3,
                telefones_trial: {} // Novo: armazena telefones que já usaram trial
            }
        };
        this.usuarioEditando = null;
        this.planoEditando = null;
        this.init();
    }

    init() {
        this.carregarDados();
        this.migrarDadosAntigos(); // Migração automática
        this.configurarEventos();
        this.atualizarDashboard();
        this.carregarUsuarios();
        this.verificarAlertas();
        this.carregarPlanosNoSelect();
    }

    migrarDadosAntigos() {
        let migrados = 0;
        
        // Verificar se há usuários da versão antiga (apenas telefone como chave)
        Object.keys(this.database.usuarios).forEach(tokenAntigo => {
            // Se o token não tem país (é apenas número), migrar
            if (/^\d+$/.test(tokenAntigo) && tokenAntigo.length >= 8) {
                const usuario = this.database.usuarios[tokenAntigo];
                
                // Criar novo token com país + telefone (Brasil como padrão)
                const novoToken = `55${tokenAntigo}`;
                
                // Atualizar usuário com dados faltantes
                usuario.pais = usuario.pais || '55';
                usuario.token = novoToken;
                usuario.telefone = usuario.telefone || tokenAntigo;
                
                // Mover para nova chave
                this.database.usuarios[novoToken] = usuario;
                delete this.database.usuarios[tokenAntigo];
                
                migrados++;
            }
        });
        
        if (migrados > 0) {
            console.log(`✅ ${migrados} usuários migrados da versão anterior`);
            this.salvarDados();
        }
    }

    carregarDados() {
        const dadosSalvos = localStorage.getItem('sistema_licencas');
        if (dadosSalvos) {
            try {
                const dados = JSON.parse(dadosSalvos);
                this.database = { ...this.database, ...dados };
                
                // Garantir que telefones_trial existe
                if (!this.database.configuracoes.telefones_trial) {
                    this.database.configuracoes.telefones_trial = {};
                }
            } catch (e) {
                console.error('Erro ao carregar dados:', e);
            }
        }
    }

    salvarDados() {
        try {
            localStorage.setItem('sistema_licencas', JSON.stringify(this.database));
            this.gerarBackup();
            return true;
        } catch (e) {
            console.error('Erro ao salvar dados:', e);
            return false;
        }
    }

    carregarPlanosNoSelect() {
        const selectPlano = document.getElementById('plano');
        if (!selectPlano) return;
        
        selectPlano.innerHTML = '';
        
        Object.keys(this.database.planos).forEach(plano => {
            const option = document.createElement('option');
            option.value = plano;
            const info = this.database.planos[plano];
            const trialText = info.trial > 0 ? ` - Trial ${info.trial}d` : '';
            option.textContent = `${plano} - R$ ${info.valor.toFixed(2)}${trialText}`;
            selectPlano.appendChild(option);
        });
    }

    configurarEventos() {
        // Novo usuário
        document.getElementById('btnNovoUsuario').addEventListener('click', () => this.abrirModal());
        
        // Salvar usuário
        document.getElementById('userForm').addEventListener('submit', (e) => this.salvarUsuario(e));
        
        // Fechar modais
        document.querySelector('.close').addEventListener('click', () => this.fecharModal());
        document.getElementById('btnCancel').addEventListener('click', () => this.fecharModal());
        
        document.querySelector('.close-planos').addEventListener('click', () => this.fecharPlanosModal());
        document.querySelector('.close-editar-plano').addEventListener('click', () => this.fecharEditarPlanoModal());
        document.getElementById('btnCancelPlano').addEventListener('click', () => this.fecharEditarPlanoModal());
        
        // Busca
        document.getElementById('searchInput').addEventListener('input', (e) => this.filtrarUsuarios(e.target.value));
        
        // Filtro status
        document.getElementById('statusFilter').addEventListener('change', (e) => this.filtrarPorStatus(e.target.value));
        
        // Exportar Excel
        document.getElementById('btnExportExcel').addEventListener('click', () => this.exportarExcel());
        
        // Backup
        document.getElementById('btnBackup').addEventListener('click', () => this.gerarBackupCompleto());
        
        // Relatório
        document.getElementById('btnRelatorio').addEventListener('click', () => this.gerarRelatorio());
        
        // Gerenciar Planos
        document.getElementById('btnGerenciarPlanos').addEventListener('click', () => this.abrirPlanosModal());
        
        // Novo Plano
        document.getElementById('btnNovoPlano').addEventListener('click', () => this.abrirEditarPlanoModal());
        
        // Salvar Plano
        document.getElementById('editarPlanoForm').addEventListener('submit', (e) => this.salvarPlano(e));

        // Mudança no select de planos
        document.getElementById('plano').addEventListener('change', (e) => this.aoMudarPlano(e));
    }

    aoMudarPlano(e) {
        const planoSelecionado = this.database.planos[e.target.value];
        if (planoSelecionado) {
            document.getElementById('valor_mensal').value = planoSelecionado.valor;
            
            if (planoSelecionado.trial > 0) {
                const hoje = new Date();
                document.getElementById('data_ativacao').value = hoje.toISOString().split('T')[0];
                
                const expiracao = new Date();
                expiracao.setDate(expiracao.getDate() + planoSelecionado.trial);
                document.getElementById('data_expiracao').value = expiracao.toISOString().split('T')[0];
                
                // Verificar se telefone já foi usado em trial
                const telefone = document.getElementById('telefone').value;
                if (telefone) {
                    this.verificarTelefoneTrial(telefone);
                }
            }
        }
    }

    verificarTelefoneTrial(telefone) {
        const telefoneLimpo = telefone.replace(/\D/g, '');
        const jaUsouTrial = this.database.configuracoes.telefones_trial[telefoneLimpo];
        
        if (jaUsouTrial) {
            const mensagem = `⚠️ ATENÇÃO: Este telefone já usou trial em ${new Date(jaUsouTrial.data).toLocaleDateString('pt-BR')}\n\nDeseja permitir novo trial?`;
            if (!confirm(mensagem)) {
                document.getElementById('plano').value = 'VIP Basic';
                document.getElementById('valor_mensal').value = this.database.planos['VIP Basic'].valor;
            }
        }
    }

    abrirModal(usuario = null) {
        this.usuarioEditando = usuario;
        const modal = document.getElementById('userModal');
        const titulo = document.getElementById('modalTitle');
        
        if (usuario) {
            titulo.textContent = '✏️ Editar Usuário';
            this.preencherFormulario(usuario);
        } else {
            titulo.textContent = '➕ Novo Usuário';
            this.limparFormulario();
        }
        
        modal.style.display = 'flex';
    }

    fecharModal() {
        document.getElementById('userModal').style.display = 'none';
        this.usuarioEditando = null;
    }

    preencherFormulario(usuario) {
        document.getElementById('nome').value = usuario.nome || '';
        document.getElementById('pais').value = usuario.pais || '55';
        document.getElementById('telefone').value = usuario.telefone || '';
        document.getElementById('email').value = usuario.email || '';
        document.getElementById('plano').value = usuario.plano || 'VIP Gold';
        document.getElementById('data_ativacao').value = usuario.data_ativacao || '';
        document.getElementById('data_expiracao').value = usuario.data_expiracao || '';
        document.getElementById('valor_mensal').value = usuario.valor_mensal || '';
    }

    limparFormulario() {
        document.getElementById('userForm').reset();
        document.getElementById('pais').value = '55';
        document.getElementById('data_ativacao').value = new Date().toISOString().split('T')[0];
        
        const dataExpiracao = new Date();
        dataExpiracao.setDate(dataExpiracao.getDate() + 30);
        document.getElementById('data_expiracao').value = dataExpiracao.toISOString().split('T')[0];
        
        const planoSelecionado = document.getElementById('plano').value;
        if (planoSelecionado && this.database.planos[planoSelecionado]) {
            document.getElementById('valor_mensal').value = this.database.planos[planoSelecionado].valor;
        }
    }

    salvarUsuario(e) {
        e.preventDefault();
        
        const formData = new FormData(e.target);
        const codigoPais = formData.get('pais');
        const telefone = formData.get('telefone');
        const plano = formData.get('plano');
        
        // Limpar telefone - remover tudo que não é número
        const telefoneLimpo = telefone.replace(/\D/g, '');
        
        // Criar token único com país + telefone
        const token = `${codigoPais}${telefoneLimpo}`;
        
        const usuario = {
            nome: formData.get('nome'),
            pais: codigoPais,
            telefone: telefoneLimpo,
            token: token,
            email: formData.get('email'),
            plano: plano,
            data_ativacao: formData.get('data_ativacao'),
            data_expiracao: formData.get('data_expiracao'),
            valor_mensal: parseFloat(formData.get('valor_mensal')),
            status: 'ativo',
            historico_pagamentos: []
        };

        // Validar telefone
        if (telefoneLimpo.length < 8) {
            alert('❌ Telefone inválido! Digite um número válido.');
            return;
        }

        // Verificar se é plano trial e se telefone já foi usado
        const infoPlano = this.database.planos[plano];
        if (infoPlano && infoPlano.trial > 0) {
            const jaUsouTrial = this.database.configuracoes.telefones_trial[telefoneLimpo];
            if (jaUsouTrial && !confirm(`⚠️ Este telefone já usou trial anteriormente em ${new Date(jaUsouTrial.data).toLocaleDateString('pt-BR')}. Deseja permitir novo trial?`)) {
                return;
            }
            
            // Registrar uso do trial
            this.database.configuracoes.telefones_trial[telefoneLimpo] = {
                data: new Date().toISOString(),
                usuario: usuario.nome,
                plano: plano
            };
        }

        if (this.usuarioEditando) {
            // Editar usuário existente
            usuario.status = this.usuarioEditando.status;
            usuario.historico_pagamentos = this.usuarioEditando.historico_pagamentos;
            
            // Se mudou o token, precisa atualizar a chave
            if (token !== this.usuarioEditando.token) {
                delete this.database.usuarios[this.usuarioEditando.token];
            }
            
            this.database.usuarios[token] = usuario;
        } else {
            // Novo usuário
            if (this.database.usuarios[token]) {
                alert('❌ Já existe um usuário com este telefone!');
                return;
            }
            usuario.historico_pagamentos.push({
                data: usuario.data_ativacao,
                valor: usuario.valor_mensal,
                status: 'pago'
            });
            this.database.usuarios[token] = usuario;
        }

        if (this.salvarDados()) {
            this.carregarUsuarios();
            this.atualizarDashboard();
            this.fecharModal();
            
            this.mostrarNotificacao(
                this.usuarioEditando ? 'Usuário atualizado com sucesso!' : 'Usuário criado com sucesso!',
                'success'
            );
        } else {
            alert('❌ Erro ao salvar dados!');
        }
    }

    carregarUsuarios() {
        const tbody = document.getElementById('usersTableBody');
        if (!tbody) return;
        
        tbody.innerHTML = '';

        Object.values(this.database.usuarios).forEach(usuario => {
            const tr = document.createElement('tr');
            const status = this.calcularStatus(usuario);
            const diasRestantes = this.calcularDiasRestantes(usuario.data_expiracao);
            const whatsappLink = this.gerarLinkWhatsApp(usuario.pais, usuario.telefone);
            const isTrial = this.database.planos[usuario.plano]?.trial > 0;
            
            // Classe especial para trial
            if (isTrial) {
                tr.className = 'usuario-trial';
            }
            
            tr.innerHTML = `
                <td>${usuario.nome}</td>
                <td>
                    <div class="telefone-com-whatsapp">
                        <span>+${usuario.pais} ${this.formatarTelefone(usuario.telefone)}</span>
                        <a href="${whatsappLink}" target="_blank" class="whatsapp-link" title="Abrir WhatsApp">
                            💬 WhatsApp
                        </a>
                    </div>
                </td>
                <td class="${isTrial ? 'plano-trial' : ''}">${usuario.plano}</td>
                <td><span class="status-badge status-${status}">${status}</span></td>
                <td>${this.formatarData(usuario.data_expiracao)} ${diasRestantes > 0 ? `(${diasRestantes}d)` : ''}</td>
                <td>R$ ${usuario.valor_mensal.toFixed(2)}</td>
                <td class="action-buttons">
                    <button class="btn btn-sm btn-primary" onclick="sistema.editarUsuario('${usuario.token}')">✏️</button>
                    <button class="btn btn-sm btn-danger" onclick="sistema.excluirUsuario('${usuario.token}')">🗑️</button>
                    <button class="btn btn-sm ${usuario.status === 'ativo' ? 'btn-warning' : 'btn-success'}" 
                            onclick="sistema.toggleStatusUsuario('${usuario.token}')">
                        ${usuario.status === 'ativo' ? '⏸️ Desativar' : '▶️ Ativar'}
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    getEmojiBandeira(codigo) {
        const bandeiras = {
            '55': '🇧🇷', '1': '🇺🇸', '54': '🇦🇷', '351': '🇵🇹', '34': '🇪🇸',
            '39': '🇮🇹', '49': '🇩🇪', '33': '🇫🇷', '44': '🇬🇧', '52': '🇲🇽',
            '51': '🇵🇪', '56': '🇨🇱', '598': '🇺🇾', '57': '🇨🇴', '593': '🇪🇨',
            '595': '🇵🇾', '591': '🇧🇴'
        };
        return bandeiras[codigo] || '🇧🇷';
    }

    formatarTelefone(telefone) {
        // Formatar telefone brasileiro (XX) XXXXX-XXXX
        if (telefone.length === 11) {
            return `(${telefone.substring(0,2)}) ${telefone.substring(2,7)}-${telefone.substring(7)}`;
        } else if (telefone.length === 10) {
            return `(${telefone.substring(0,2)}) ${telefone.substring(2,6)}-${telefone.substring(6)}`;
        }
        return telefone;
    }

    gerarLinkWhatsApp(pais, telefone) {
        const numeroLimpo = telefone.replace(/\D/g, '');
        return `https://wa.me/${pais}${numeroLimpo}`;
    }

    toggleStatusUsuario(token) {
        const usuario = this.database.usuarios[token];
        if (!usuario) return;
        
        if (usuario.status === 'ativo') {
            usuario.status = 'desativado';
            this.mostrarNotificacao(`Usuário ${usuario.nome} DESATIVADO`, 'warning');
        } else {
            usuario.status = 'ativo';
            this.mostrarNotificacao(`Usuário ${usuario.nome} ATIVADO`, 'success');
        }
        
        this.salvarDados();
        this.carregarUsuarios();
        this.atualizarDashboard();
    }

    editarUsuario(token) {
        const usuario = this.database.usuarios[token];
        if (usuario) {
            this.abrirModal(usuario);
        }
    }

    excluirUsuario(token) {
        const usuario = this.database.usuarios[token];
        if (usuario && confirm(`Tem certeza que deseja excluir o usuário ${usuario.nome}?`)) {
            delete this.database.usuarios[token];
            this.salvarDados();
            this.carregarUsuarios();
            this.atualizarDashboard();
            this.mostrarNotificacao('Usuário excluído com sucesso!', 'success');
        }
    }

    calcularStatus(usuario) {
        if (usuario.status === 'desativado') return 'desativado';
        
        const hoje = new Date();
        const expiracao = new Date(usuario.data_expiracao);
        
        if (expiracao < hoje) return 'expirado';
        return 'ativo';
    }

    calcularDiasRestantes(dataExpiracao) {
        const hoje = new Date();
        const expiracao = new Date(dataExpiracao);
        const diff = expiracao - hoje;
        return Math.ceil(diff / (1000 * 60 * 60 * 24));
    }

    formatarData(data) {
        return new Date(data).toLocaleDateString('pt-BR');
    }

    atualizarDashboard() {
        const usuarios = Object.values(this.database.usuarios);
        const ativos = usuarios.filter(u => this.calcularStatus(u) === 'ativo').length;
        const desativados = usuarios.filter(u => this.calcularStatus(u) === 'desativado').length;
        const expirando = usuarios.filter(u => {
            const dias = this.calcularDiasRestantes(u.data_expiracao);
            return dias <= this.database.configuracoes.dias_alerta_expiracao && dias > 0 && this.calcularStatus(u) === 'ativo';
        }).length;
        
        const trialAtivos = usuarios.filter(u => {
            const isTrial = this.database.planos[u.plano]?.trial > 0;
            return isTrial && this.calcularStatus(u) === 'ativo';
        }).length;
        
        const receitaMensal = usuarios
            .filter(u => this.calcularStatus(u) === 'ativo')
            .reduce((sum, u) => sum + u.valor_mensal, 0);

        document.getElementById('totalAtivos').textContent = ativos;
        document.getElementById('receitaMensal').textContent = `R$ ${receitaMensal.toFixed(2)}`;
        document.getElementById('desativados').textContent = desativados;
        document.getElementById('expirando').textContent = expirando;
    }

    filtrarUsuarios(termo) {
        const linhas = document.querySelectorAll('#usersTableBody tr');
        termo = termo.toLowerCase();
        
        linhas.forEach(linha => {
            const texto = linha.textContent.toLowerCase();
            linha.style.display = texto.includes(termo) ? '' : 'none';
        });
    }

    filtrarPorStatus(status) {
        const linhas = document.querySelectorAll('#usersTableBody tr');
        
        linhas.forEach(linha => {
            if (status === 'all') {
                linha.style.display = '';
                return;
            }
            
            if (status === 'trial') {
                // Filtrar por planos trial
                const plano = linha.cells[2].textContent;
                const isTrial = Object.keys(this.database.planos).some(p => 
                    p === plano && this.database.planos[p].trial > 0
                );
                linha.style.display = isTrial ? '' : 'none';
                return;
            }
            
            if (status === 'proximo_vencer') {
                // Filtrar por próximos a vencer (5 dias)
                const diasText = linha.cells[4].textContent;
                const diasMatch = diasText.match(/\((\d+)d\)/);
                if (diasMatch) {
                    const dias = parseInt(diasMatch[1]);
                    linha.style.display = dias <= 5 ? '' : 'none';
                } else {
                    linha.style.display = 'none';
                }
                return;
            }
            
            const statusElement = linha.querySelector('.status-badge');
            if (statusElement) {
                const statusUsuario = statusElement.className.includes(status) ? status : '';
                linha.style.display = statusUsuario ? '' : 'none';
            }
        });
    }

    exportarExcel() {
        try {
            const usuarios = Object.values(this.database.usuarios).map(u => ({
                Nome: u.nome,
                Telefone: `+${u.pais} ${u.telefone}`,
                Email: u.email || '',
                Plano: u.plano,
                Status: this.calcularStatus(u),
                'Data Ativação': u.data_ativacao,
                'Data Expiração': u.data_expiracao,
                'Valor Mensal': u.valor_mensal,
                'Dias Restantes': this.calcularDiasRestantes(u.data_expiracao),
                'Já Usou Trial': this.database.configuracoes.telefones_trial[u.telefone] ? 'Sim' : 'Não'
            }));

            const ws = XLSX.utils.json_to_sheet(usuarios);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Usuários");
            XLSX.writeFile(wb, "usuarios_licencas.xlsx");
            
            this.mostrarNotificacao('Planilha exportada com sucesso!', 'success');
        } catch (error) {
            alert('❌ Erro ao exportar Excel: ' + error.message);
        }
    }

    verificarAlertas() {
        const alertas = [];
        const hoje = new Date();
        
        Object.values(this.database.usuarios).forEach(usuario => {
            const status = this.calcularStatus(usuario);
            const diasRestantes = this.calcularDiasRestantes(usuario.data_expiracao);
            
            if (status === 'desativado') {
                alertas.push(`${usuario.nome} DESATIVADO`);
            } else if (diasRestantes <= this.database.configuracoes.dias_alerta_expiracao && diasRestantes > 0) {
                alertas.push(`${usuario.nome} expira em ${diasRestantes} dias`);
            } else if (diasRestantes <= 0 && status !== 'desativado') {
                alertas.push(`${usuario.nome} EXPIRADO`);
            }
        });

        const alertSection = document.getElementById('alertSection');
        const alertText = document.getElementById('alertText');
        
        if (alertas.length > 0) {
            alertText.innerHTML = '⚠️ ' + alertas.join(' • ');
            alertSection.style.display = 'block';
        } else {
            alertSection.style.display = 'none';
        }
    }

    gerarBackup() {
        const timestamp = new Date().toISOString().split('T')[0];
        const backupData = {
            ...this.database,
            backup_date: timestamp
        };
        localStorage.setItem(`backup_${timestamp}`, JSON.stringify(backupData));
    }

    gerarBackupCompleto() {
        try {
            const data = JSON.stringify(this.database, null, 2);
            const blob = new Blob([data], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup_licencas_${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            this.mostrarNotificacao('Backup gerado com sucesso!', 'success');
        } catch (error) {
            alert('❌ Erro ao gerar backup: ' + error.message);
        }
    }

    gerarRelatorio() {
        const usuarios = Object.values(this.database.usuarios);
        const ativos = usuarios.filter(u => this.calcularStatus(u) === 'ativo').length;
        const desativados = usuarios.filter(u => this.calcularStatus(u) === 'desativado').length;
        const expirados = usuarios.filter(u => this.calcularStatus(u) === 'expirado').length;
        const trialAtivos = usuarios.filter(u => {
            const isTrial = this.database.planos[u.plano]?.trial > 0;
            return isTrial && this.calcularStatus(u) === 'ativo';
        }).length;
        
        const receitaTotal = usuarios
            .filter(u => this.calcularStatus(u) === 'ativo')
            .reduce((sum, u) => sum + u.valor_mensal, 0);

        const relatorio = `
📊 RELATÓRIO DO SISTEMA

👥 Total de Usuários: ${usuarios.length}
✅ Ativos: ${ativos}
⏸️ Desativados: ${desativados}
❌ Expirados: ${expirados}
🎯 Trial Ativos: ${trialAtivos}
💰 Receita Mensal: R$ ${receitaTotal.toFixed(2)}
📅 Gerado em: ${new Date().toLocaleDateString('pt-BR')}

USUÁRIOS DESATIVADOS:
${usuarios.filter(u => this.calcularStatus(u) === 'desativado').map(u => `• ${u.nome}`).join('\n') || 'Nenhum'}

USUÁRIOS EXPIRANDO EM BREVE:
${usuarios.filter(u => {
    const dias = this.calcularDiasRestantes(u.data_expiracao);
    return dias <= 7 && dias > 0 && this.calcularStatus(u) === 'ativo';
}).map(u => `• ${u.nome} (${this.calcularDiasRestantes(u.data_expiracao)}d)`).join('\n') || 'Nenhum'}

TELEFONES QUE JÁ USARAM TRIAL:
${Object.keys(this.database.configuracoes.telefones_trial).map(tel => {
    const info = this.database.configuracoes.telefones_trial[tel];
    return `• +55 ${tel} (${new Date(info.data).toLocaleDateString('pt-BR')})`;
}).join('\n') || 'Nenhum'}
        `.trim();

        alert(relatorio);
    }

    // SISTEMA DE PLANOS
    abrirPlanosModal() {
        const modal = document.getElementById('planosModal');
        modal.style.display = 'flex';
        this.carregarListaPlanos();
    }

    fecharPlanosModal() {
        document.getElementById('planosModal').style.display = 'none';
    }

    carregarListaPlanos() {
        const planosList = document.getElementById('planosList');
        if (!planosList) return;
        
        planosList.innerHTML = '';

        Object.keys(this.database.planos).forEach(nomePlano => {
            const info = this.database.planos[nomePlano];
            const div = document.createElement('div');
            div.className = `plano-item ${info.trial > 0 ? 'plano-trial' : ''}`;
            
            div.innerHTML = `
                <div class="plano-info">
                    <h4>${nomePlano}</h4>
                    <p>R$ ${info.valor.toFixed(2)} | ${info.dias_validade} dias de validade</p>
                    ${info.trial > 0 ? `<p><strong>Trial: ${info.trial} dias</strong></p>` : ''}
                </div>
                <div class="plano-actions">
                    <button class="btn btn-sm btn-primary" onclick="sistema.abrirEditarPlanoModal('${nomePlano}')">✏️</button>
                    <button class="btn btn-sm btn-danger" onclick="sistema.excluirPlano('${nomePlano}')">🗑️</button>
                </div>
            `;
            planosList.appendChild(div);
        });
    }

    abrirEditarPlanoModal(nomePlano = null) {
        this.planoEditando = nomePlano;
        const modal = document.getElementById('editarPlanoModal');
        const titulo = document.getElementById('editarPlanoTitle');
        
        if (nomePlano) {
            titulo.textContent = '✏️ Editar Plano';
            this.preencherFormularioPlano(nomePlano);
        } else {
            titulo.textContent = '➕ Novo Plano';
            this.limparFormularioPlano();
        }
        
        modal.style.display = 'flex';
    }

    fecharEditarPlanoModal() {
        document.getElementById('editarPlanoModal').style.display = 'none';
        this.planoEditando = null;
    }

    preencherFormularioPlano(nomePlano) {
        const info = this.database.planos[nomePlano];
        document.getElementById('planoNome').value = nomePlano;
        document.getElementById('planoValor').value = info.valor;
        document.getElementById('planoDias').value = info.dias_validade;
        document.getElementById('planoTrial').value = info.trial || 0;
    }

    limparFormularioPlano() {
        document.getElementById('editarPlanoForm').reset();
        document.getElementById('planoDias').value = 30;
        document.getElementById('planoTrial').value = 0;
    }

    salvarPlano(e) {
        e.preventDefault();
        
        const formData = new FormData(e.target);
        const nomePlano = formData.get('planoNome').trim();
        const valor = parseFloat(formData.get('planoValor'));
        const dias = parseInt(formData.get('planoDias'));
        const trial = parseInt(formData.get('planoTrial')) || 0;

        if (!nomePlano) {
            alert('❌ Nome do plano é obrigatório!');
            return;
        }

        if (this.planoEditando && this.planoEditando !== nomePlano) {
            // Se mudou o nome, excluir o antigo
            delete this.database.planos[this.planoEditando];
        }

        this.database.planos[nomePlano] = {
            valor: valor,
            dias_validade: dias,
            trial: trial
        };

        if (this.salvarDados()) {
            this.carregarPlanosNoSelect();
            this.carregarListaPlanos();
            this.fecharEditarPlanoModal();
            
            this.mostrarNotificacao(
                this.planoEditando ? 'Plano atualizado com sucesso!' : 'Plano criado com sucesso!',
                'success'
            );
        }
    }

    excluirPlano(nomePlano) {
        // Verificar se há usuários usando este plano
        const usuariosComPlano = Object.values(this.database.usuarios).filter(u => u.plano === nomePlano);
        
        if (usuariosComPlano.length > 0) {
            alert(`Não é possível excluir! Existem ${usuariosComPlano.length} usuários com este plano.`);
            return;
        }
        
        if (confirm(`Tem certeza que deseja excluir o plano "${nomePlano}"?`)) {
            delete this.database.planos[nomePlano];
            this.salvarDados();
            this.carregarPlanosNoSelect();
            this.carregarListaPlanos();
            this.mostrarNotificacao(`Plano "${nomePlano}" excluído!`, 'success');
        }
    }

    mostrarNotificacao(mensagem, tipo) {
        // Implementação simples de notificação
        console.log(`${tipo}: ${mensagem}`);
        // Pode ser melhorada com toast notifications
    }
}

// Inicializar o sistema quando a página carregar
let sistema;
document.addEventListener('DOMContentLoaded', () => {
    sistema = new SistemaLicencas();
});