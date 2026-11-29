import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../state/app_state.dart';

class AgendaTab extends StatefulWidget {
  const AgendaTab({super.key});

  @override
  State<AgendaTab> createState() => _AgendaTabState();
}

class _AgendaTabState extends State<AgendaTab> {
  String _selectedDate = AppState.todayIso();
  String _statusFilter = 'todas';

  static const _statuses = [
    ('todas', 'Todas'),
    ('agendada', 'Agendadas'),
    ('progreso', 'En progreso'),
    ('completada', 'Completadas'),
    ('pagada', 'Pagadas'),
    ('cancelada', 'Canceladas'),
  ];

  Color _statusColor(String est) {
    switch (est) {
      case 'progreso':
        return const Color(0xFFF59E0B);
      case 'completada':
        return const Color(0xFF10B981);
      case 'pagada':
        return const Color(0xFF22C55E);
      case 'cancelada':
        return const Color(0xFFEF4444);
      default:
        return const Color(0xFF6366F1);
    }
  }

  String _statusLabel(String est) {
    switch (est) {
      case 'progreso':
        return 'En progreso';
      case 'completada':
        return 'Completada';
      case 'pagada':
        return 'Pagada';
      case 'cancelada':
        return 'Cancelada';
      default:
        return 'Agendada';
    }
  }

  Future<void> _pickDate() async {
    final parts = _selectedDate.split('-').map(int.parse).toList();
    final initial = DateTime(parts[0], parts[1], parts[2]);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );
    if (picked != null) {
      setState(() {
        _selectedDate =
            '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
      });
    }
  }

  Future<void> _openNewCitaDialog(AppState app) async {
    final cliCtrl = TextEditingController();
    final telCtrl = TextEditingController();
    final horaCtrl = TextEditingController(text: '10:00');
    final servicios = app.servicios;
    final esps = app.especialistas;
    String selServ = servicios.isNotEmpty ? (servicios.first['nombre']?.toString() ?? '') : '';
    num selPrecio = servicios.isNotEmpty ? (num.tryParse('${servicios.first['precio']}') ?? 0) : 0;
    String selEsp = esps.isNotEmpty ? (esps.first['nombre']?.toString() ?? '') : '';

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                8,
                20,
                MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Nueva cita',
                      style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: cliCtrl,
                      decoration: const InputDecoration(labelText: 'Nombre del cliente *'),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: telCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(labelText: 'WhatsApp del cliente'),
                    ),
                    const SizedBox(height: 10),
                    if (servicios.isNotEmpty)
                      DropdownButtonFormField<String>(
                        initialValue: selServ,
                        decoration: const InputDecoration(labelText: 'Servicio'),
                        items: servicios
                            .map((s) {
                              final nom = s['nombre']?.toString() ?? '';
                              return DropdownMenuItem(
                                value: nom,
                                child: Text('$nom · ${AppState.cop(num.tryParse('${s['precio']}') ?? 0)}'),
                              );
                            })
                            .toList(),
                        onChanged: (v) {
                          final m = servicios.firstWhere(
                            (s) => s['nombre']?.toString() == v,
                            orElse: () => {},
                          );
                          setModalState(() {
                            selServ = v ?? '';
                            selPrecio = num.tryParse('${m['precio']}') ?? 0;
                          });
                        },
                      ),
                    const SizedBox(height: 10),
                    if (esps.isNotEmpty)
                      DropdownButtonFormField<String>(
                        initialValue: selEsp,
                        decoration: const InputDecoration(labelText: 'Trabajador'),
                        items: esps
                            .map((e) {
                              final nom = e['nombre']?.toString() ?? '';
                              return DropdownMenuItem(value: nom, child: Text(nom));
                            })
                            .toList(),
                        onChanged: (v) => setModalState(() => selEsp = v ?? ''),
                      ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: horaCtrl,
                      decoration: const InputDecoration(labelText: 'Hora (HH:MM, ej. 14:30)'),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: () async {
                        final cli = cliCtrl.text.trim();
                        if (cli.isEmpty) return;
                        await app.addOrUpdateCita({
                          'id': 'c-${DateTime.now().millisecondsSinceEpoch}',
                          'cliente': cli,
                          'telefono': telCtrl.text.trim(),
                          'servicio': selServ.isEmpty ? 'Servicio general' : selServ,
                          'especialista': selEsp.isEmpty ? 'General' : selEsp,
                          'fecha': _selectedDate,
                          'hora': horaCtrl.text.trim().isEmpty ? '10:00' : horaCtrl.text.trim(),
                          'precio': selPrecio,
                          'estado': 'agendada',
                        });
                        if (ctx.mounted) Navigator.pop(ctx);
                      },
                      child: const Text('Guardar cita en Supabase'),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final citasDia = app.citas.where((c) {
      if (c['fecha']?.toString() != _selectedDate) return false;
      if (_statusFilter != 'todas' && c['estado']?.toString() != _statusFilter) {
        return false;
      }
      return true;
    }).toList()
      ..sort((a, b) => (a['hora']?.toString() ?? '').compareTo(b['hora']?.toString() ?? ''));

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openNewCitaDialog(app),
        icon: const Icon(Icons.add),
        label: const Text('Nueva cita'),
      ),
      body: RefreshIndicator(
        onRefresh: app.refreshAdminFromCloud,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
          children: [
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _pickDate,
                    icon: const Icon(Icons.calendar_month_outlined),
                    label: Text(
                      _selectedDate == AppState.todayIso()
                          ? 'Hoy ($_selectedDate)'
                          : _selectedDate,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                if (_selectedDate != AppState.todayIso())
                  TextButton(
                    onPressed: () => setState(() => _selectedDate = AppState.todayIso()),
                    child: const Text('Ir a hoy'),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: _statuses.map((st) {
                  final active = _statusFilter == st.$1;
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(st.$2),
                      selected: active,
                      onSelected: (_) => setState(() => _statusFilter = st.$1),
                    ),
                  );
                }).toList(),
              ),
            ),
            const SizedBox(height: 14),
            if (citasDia.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(28),
                  child: Column(
                    children: [
                      Icon(
                        Icons.event_available_outlined,
                        size: 42,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      const SizedBox(height: 10),
                      const Text(
                        'No hay citas para este filtro',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Toca "Nueva cita" para agendar y sincronizar al instante.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13),
                      ),
                    ],
                  ),
                ),
              )
            else
              ...citasDia.map((c) {
                final est = c['estado']?.toString() ?? 'agendada';
                final col = _statusColor(est);
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                c['cliente']?.toString() ?? 'Cliente',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 16,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: col.withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                _statusLabel(est),
                                style: TextStyle(
                                  color: col,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          '${c['servicio'] ?? ''} · ${c['especialista'] ?? ''}',
                          style: const TextStyle(fontSize: 13.5),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              '🕒 ${c['hora'] ?? ''}  ·  ${AppState.cop(num.tryParse('${c['precio']}') ?? 0)}',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                            ),
                            PopupMenuButton<String>(
                              icon: const Icon(Icons.more_horiz),
                              onSelected: (next) => app.updateCitaStatus(
                                c['id']?.toString() ?? '',
                                next,
                              ),
                              itemBuilder: (_) => const [
                                PopupMenuItem(value: 'agendada', child: Text('Marcar Agendada')),
                                PopupMenuItem(value: 'progreso', child: Text('Iniciar (En progreso)')),
                                PopupMenuItem(value: 'completada', child: Text('Marcar Completada')),
                                PopupMenuItem(value: 'pagada', child: Text('Cobrar (Pagada)')),
                                PopupMenuItem(value: 'cancelada', child: Text('Cancelar cita')),
                              ],
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
