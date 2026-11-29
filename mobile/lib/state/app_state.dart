import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../core/network/api_client.dart';
import '../core/storage/secure_storage.dart';

class AppState extends ChangeNotifier {
  bool _initialized = false;
  bool _loading = false;
  String? _role; // 'admin' | 'trabajador'
  String _palette = 'purple';
  bool _isDark = true;

  Map<String, dynamic> _user = {};
  Map<String, dynamic> _store = {};
  Map<String, dynamic> _workerData = {};
  Set<String> _workerReadNotifs = {};

  bool get initialized => _initialized;
  bool get loading => _loading;
  bool get isLoggedIn => _role != null;
  String? get role => _role;
  String get palette => _palette;
  bool get isDark => _isDark;

  Map<String, dynamic> get user => _user;
  Map<String, dynamic> get store => _store;
  Map<String, dynamic> get workerData => _workerData;
  Set<String> get workerReadNotifs => _workerReadNotifs;

  static final NumberFormat _copFmt = NumberFormat('#,##0', 'es_CO');
  static String cop(num value) => '\$ ${_copFmt.format(value.round())}';

  static String todayIso() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  }

  List<Map<String, dynamic>> _listOf(String key) {
    final raw = _store[key];
    if (raw is List) {
      return raw
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    }
    return [];
  }

  List<Map<String, dynamic>> get citas => _listOf('citas');
  List<Map<String, dynamic>> get clientes => _listOf('clientes');
  List<Map<String, dynamic>> get especialistas => _listOf('especialistas');
  List<Map<String, dynamic>> get servicios => _listOf('servicios');
  List<Map<String, dynamic>> get productos => _listOf('productos');
  List<Map<String, dynamic>> get movimientos => _listOf('movimientos');
  List<Map<String, dynamic>> get cierres => _listOf('cierres');

  Future<void> init() async {
    final (pal, dark) = await SecureStorageService.loadTheme();
    _palette = pal;
    _isDark = dark;
    _workerReadNotifs = await SecureStorageService.getWorkerReadNotifs();

    final token = await SecureStorageService.getToken();
    final savedRole = await SecureStorageService.getRole();
    if (token != null && token.isNotEmpty && savedRole != null) {
      _role = savedRole;
      if (savedRole == 'admin') {
        _user = await SecureStorageService.getSavedUser() ?? {};
        _store = await SecureStorageService.getSavedStore() ?? {};
        refreshAdminFromCloud();
      } else if (savedRole == 'trabajador') {
        _workerData = await SecureStorageService.getSavedWorkerData() ?? {};
        refreshWorkerFromCloud();
      }
    }
    _initialized = true;
    notifyListeners();
  }

  Future<void> setTheme({String? palette, bool? isDark}) async {
    if (palette != null) _palette = palette;
    if (isDark != null) _isDark = isDark;
    await SecureStorageService.saveTheme(_palette, _isDark);
    if (_role == 'admin') {
      final cfg = Map<String, dynamic>.from(
        (_store['configuracion'] is Map ? _store['configuracion'] : {}) as Map,
      );
      cfg['colorTema'] = _palette;
      cfg['apariencia'] = _isDark ? 'oscuro' : 'claro';
      _store['configuracion'] = cfg;
      syncAdminToCloud();
    }
    notifyListeners();
  }

  Future<String?> login(String identificador, String password) async {
    _loading = true;
    notifyListeners();
    try {
      final res = await ApiClient.post(
        '/api/auth/login',
        withAuth: false,
        body: {'identificador': identificador.trim(), 'password': password},
      );
      if (!res.ok) {
        return res.error ?? 'Credenciales incorrectas.';
      }
      final token = res.data['token']?.toString() ?? '';
      final rol = res.data['rol']?.toString() ?? 'admin';
      if (token.isEmpty) {
        return 'No se recibió token móvil del servidor.';
      }

      if (rol == 'trabajador') {
        _role = 'trabajador';
        _workerData = Map<String, dynamic>.from(res.data);
        await SecureStorageService.saveSession(
          token: token,
          role: 'trabajador',
          workerData: _workerData,
        );
      } else {
        _role = 'admin';
        _user = Map<String, dynamic>.from((res.data['user'] ?? {}) as Map);
        _store = Map<String, dynamic>.from((res.data['store'] ?? {}) as Map);
        final cfg = _store['configuracion'];
        if (cfg is Map) {
          if (cfg['colorTema'] is String) _palette = cfg['colorTema'] as String;
          if (cfg['apariencia'] == 'claro') _isDark = false;
          if (cfg['apariencia'] == 'oscuro') _isDark = true;
        }
        await SecureStorageService.saveSession(
          token: token,
          role: 'admin',
          user: _user,
          store: _store,
        );
      }
      return null;
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<String?> registerBusiness(Map<String, dynamic> payload) async {
    _loading = true;
    notifyListeners();
    try {
      final res = await ApiClient.post(
        '/api/auth/registro',
        withAuth: false,
        body: payload,
      );
      if (!res.ok) {
        return res.error ?? 'No se pudo completar el registro.';
      }
      final token = res.data['token']?.toString() ?? '';
      _role = 'admin';
      _user = Map<String, dynamic>.from((res.data['user'] ?? {}) as Map);
      _store = {
        'citas': [],
        'clientes': [],
        'especialistas': [],
        'servicios': [],
        'productos': [],
        'movimientos': [],
        'cierres': [],
        'configuracion': {
          'colorTema': _palette,
          'apariencia': _isDark ? 'oscuro' : 'claro',
        },
      };
      await SecureStorageService.saveSession(
        token: token,
        role: 'admin',
        user: _user,
        store: _store,
      );
      await refreshAdminFromCloud();
      return null;
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<void> refreshAdminFromCloud() async {
    if (_role != 'admin') return;
    final res = await ApiClient.get('/api/supabase/load');
    if (res.statusCode == 401) {
      await logout();
      return;
    }
    if (res.ok && res.data['user'] is Map && res.data['store'] is Map) {
      _user = Map<String, dynamic>.from(res.data['user'] as Map);
      _store = Map<String, dynamic>.from(res.data['store'] as Map);
      await SecureStorageService.saveAdminData(_user, _store);
      notifyListeners();
    }
  }

  Future<bool> syncAdminToCloud() async {
    if (_role != 'admin') return false;
    await SecureStorageService.saveAdminData(_user, _store);
    notifyListeners();
    final res = await ApiClient.post(
      '/api/assistant/sync',
      body: {
        'telefono': _user['telefono'] ?? '',
        'user': _user,
        'store': _store,
      },
    );
    return res.ok;
  }

  Future<void> addOrUpdateCita(Map<String, dynamic> cita) async {
    final list = citas;
    final id = cita['id']?.toString() ?? '';
    final idx = list.indexWhere((c) => c['id']?.toString() == id);
    if (idx >= 0) {
      list[idx] = cita;
    } else {
      list.insert(0, cita);
    }
    _store['citas'] = list;
    await syncAdminToCloud();
  }

  Future<void> updateCitaStatus(String id, String estado) async {
    final list = citas;
    for (final c in list) {
      if (c['id']?.toString() == id) {
        c['estado'] = estado;
        break;
      }
    }
    _store['citas'] = list;
    await syncAdminToCloud();
  }

  Future<void> addCliente(Map<String, dynamic> cliente) async {
    final list = clientes;
    list.insert(0, cliente);
    _store['clientes'] = list;
    await syncAdminToCloud();
  }

  Future<void> addMovimiento(Map<String, dynamic> mov) async {
    final list = movimientos;
    list.insert(0, mov);
    _store['movimientos'] = list;
    await syncAdminToCloud();
  }

  Future<void> addServicio(Map<String, dynamic> srv) async {
    final list = servicios;
    list.insert(0, srv);
    _store['servicios'] = list;
    await syncAdminToCloud();
  }

  Future<void> addEspecialista(Map<String, dynamic> esp) async {
    final list = especialistas;
    list.insert(0, esp);
    _store['especialistas'] = list;
    await syncAdminToCloud();
  }

  Future<void> addProducto(Map<String, dynamic> prod) async {
    final list = productos;
    list.insert(0, prod);
    _store['productos'] = list;
    await syncAdminToCloud();
  }

  /// Actualiza perfil del negocio (el nombre del negocio es inmutable)
  Future<void> updateAdminProfile({
    required String email,
    required String ciudad,
    required String direccion,
    required String telefono,
  }) async {
    _user['email'] = email.trim();
    _user['ciudad'] = ciudad.trim();
    _user['direccion'] = direccion.trim();
    if (telefono.trim().isNotEmpty) {
      final clean = telefono.replaceAll(RegExp(r'\D'), '');
      _user['telefono'] = clean.length == 10 ? '+57 $clean' : telefono.trim();
    }
    await syncAdminToCloud();
  }

  Future<void> refreshWorkerFromCloud() async {
    if (_role != 'trabajador') return;
    final res = await ApiClient.get('/api/trabajador/panel');
    if (res.statusCode == 401 || res.data['deleted'] == true) {
      await logout();
      return;
    }
    if (res.ok && res.data['trabajador'] is Map) {
      _workerData = Map<String, dynamic>.from(res.data);
      await SecureStorageService.saveWorkerData(_workerData);
      notifyListeners();
    }
  }

  Future<String?> updateWorkerProfile({
    required String telefono,
    required String correo,
  }) async {
    final tr = (_workerData['trabajador'] is Map
        ? Map<String, dynamic>.from(_workerData['trabajador'] as Map)
        : <String, dynamic>{});
    final neg = (_workerData['negocio'] is Map
        ? Map<String, dynamic>.from(_workerData['negocio'] as Map)
        : <String, dynamic>{});
    final res = await ApiClient.post(
      '/api/trabajador/perfil',
      body: {
        'id_especialista': tr['id_especialista'] ?? '',
        'telefono': telefono.replaceAll(RegExp(r'\D'), ''),
        'correo': correo.trim().toLowerCase(),
        'nombre': tr['nombre'] ?? 'Trabajador',
        'negocio': neg['nombre'] ?? 'Turnix',
        'aceptoTerminos': true,
        'aceptoPrivacidad': true,
      },
    );
    if (!res.ok) return res.error ?? 'No se pudo actualizar el perfil.';
    await refreshWorkerFromCloud();
    return null;
  }

  List<Map<String, dynamic>> get workerTodayUnreadNotifs {
    final raw = _workerData['citas'];
    if (raw is! List) return [];
    final hoy = todayIso();
    return raw
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .where((c) {
          final est = c['estado']?.toString() ?? '';
          final key = 'wp-res:${c['id']}';
          return c['fecha'] == hoy &&
              (est == 'agendada' || est == 'progreso') &&
              !_workerReadNotifs.contains(key);
        })
        .toList();
  }

  Future<void> markWorkerNotifsRead(Iterable<String> keys) async {
    _workerReadNotifs.addAll(keys);
    await SecureStorageService.saveWorkerReadNotifs(_workerReadNotifs);
    notifyListeners();
  }

  Future<void> logout() async {
    try {
      await ApiClient.post('/api/auth/logout');
    } catch (_) {}
    await SecureStorageService.clearSession();
    _role = null;
    _user = {};
    _store = {};
    _workerData = {};
    notifyListeners();
  }
}
